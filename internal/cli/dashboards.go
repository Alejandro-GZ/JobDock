package cli

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"text/tabwriter"
	"time"
)

const maxDashboardConfig = 64 << 10

// usageError reports invalid arguments with ExitUsage instead of ExitError.
type usageError struct{ message string }

func (e usageError) Error() string { return e.message }

func usagef(format string, args ...any) error { return usageError{fmt.Sprintf(format, args...)} }

type dashboardSummary struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	IsDefault bool      `json:"is_default"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type dashboardList struct {
	Items    []dashboardSummary `json:"items"`
	ActiveID string             `json:"active_dashboard_id"`
}

type dashboardTemplateRef struct {
	TemplateID      string `json:"template_id"`
	TemplateVersion int    `json:"template_version"`
	SchemaVersion   int    `json:"schema_version"`
}

type dashboardConfiguration struct {
	SchemaVersion    int                   `json:"schema_version"`
	Widgets          json.RawMessage       `json:"widgets"`
	Appearance       json.RawMessage       `json:"appearance,omitempty"`
	MaterializedFrom *dashboardTemplateRef `json:"materialized_from,omitempty"`
}

type templateResolution struct {
	dashboardTemplateRef
	AttemptID      string            `json:"attempt_id"`
	Compatibility  string            `json:"compatibility"`
	FallbackReason string            `json:"fallback_reason"`
	Widgets        []json.RawMessage `json:"widgets"`
	SlotResults    []struct {
		WidgetID string `json:"widget_id"`
		SlotID   string `json:"slot_id"`
		Status   string `json:"status"`
	} `json:"slot_results"`
}

type createdDashboard struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	JobID       string   `json:"job_id"`
	Created     bool     `json:"created"`
	Active      bool     `json:"active"`
	WidgetCount int      `json:"widget_count"`
	TemplateID  string   `json:"template_id,omitempty"`
	AttemptID   string   `json:"attempt_id,omitempty"`
	Warnings    []string `json:"warnings"`
}

const dashboardsUsage = "Usage: jobdock dashboards <create|list|get|templates> [options] [job-id]"

func (a *App) dashboards(ctx context.Context, client *Client, format string, args []string) error {
	if len(args) == 0 {
		return usagef("%s", dashboardsUsage)
	}
	switch args[0] {
	case "create":
		return a.createDashboard(ctx, client, format, args[1:])
	case "list":
		return a.listDashboards(ctx, client, format, args[1:])
	case "get":
		return a.getDashboard(ctx, client, args[1:])
	case "templates":
		return a.dashboardTemplates(ctx, client, format, args[1:])
	case "help", "-h", "--help":
		fmt.Fprintln(a.Err, dashboardsUsage)
		return flag.ErrHelp
	}
	return usagef("unknown dashboards command: %s", args[0])
}

func (a *App) createDashboard(ctx context.Context, client *Client, format string, args []string) error {
	fs := flag.NewFlagSet("dashboards create", flag.ContinueOnError)
	fs.SetOutput(a.Err)
	fs.Usage = func() {
		fmt.Fprintln(a.Err, "Usage: jobdock dashboards create --name NAME [--template ID [--attempt ID] | --config FILE] [--if-not-exists] [--no-activate] <job-id>")
		fs.PrintDefaults()
	}
	name := fs.String("name", "", "dashboard name, unique within the job (required)")
	template := fs.String("template", "", "official template ID; see 'jobdock dashboards templates'")
	attempt := fs.String("attempt", "", "attempt whose data sources resolve the template (default: latest)")
	configPath := fs.String("config", "", "JSON dashboard configuration file, or - for standard input")
	ifNotExists := fs.Bool("if-not-exists", false, "succeed with the existing dashboard, unchanged, when the name is taken")
	noActivate := fs.Bool("no-activate", false, "keep the current dashboard selected in the web interface")
	if err := fs.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return err
		}
		return usagef("%v", err)
	}
	*name = strings.TrimSpace(*name)
	switch {
	case fs.NArg() != 1:
		return usagef("dashboards create requires exactly one job ID after the options")
	case len(*name) < 1 || len(*name) > 128:
		return usagef("--name must contain 1-128 characters")
	case *template != "" && *configPath != "":
		return usagef("use either --template or --config, not both")
	case *attempt != "" && *template == "":
		return usagef("--attempt only applies together with --template")
	}
	jobID := fs.Arg(0)
	// Read local input first so mistakes in it never depend on the server.
	var config *dashboardConfiguration
	if *configPath != "" {
		loaded, err := a.readDashboardConfig(*configPath)
		if err != nil {
			return err
		}
		config = loaded
	}
	// Retries stop here, before a template is resolved against data that may have changed.
	if *ifNotExists {
		existing, err := a.findDashboard(ctx, client, jobID, *name)
		if err != nil {
			return err
		}
		if existing != nil {
			return a.writeCreatedDashboard(format, *existing)
		}
	}
	result := createdDashboard{Created: true, JobID: jobID, Warnings: []string{}}
	if *template != "" {
		resolution, err := resolveTemplate(ctx, client, jobID, *template, *attempt)
		if err != nil {
			return err
		}
		widgets, err := json.Marshal(resolution.Widgets)
		if err != nil {
			return err
		}
		ref := resolution.dashboardTemplateRef
		config = &dashboardConfiguration{SchemaVersion: 1, Widgets: widgets, MaterializedFrom: &ref}
		result.AttemptID = resolution.AttemptID
		if missing := unresolvedSlots(resolution); len(missing) > 0 {
			result.Warnings = append(result.Warnings, "some template sources are not available in this job: "+strings.Join(missing, ", "))
		}
	}
	body := map[string]any{"name": *name, "make_active": !*noActivate}
	if config != nil {
		body["configuration"] = config
	}
	resp, err := client.Do(ctx, http.MethodPost, dashboardsPath(jobID), body)
	if err != nil {
		var apiErr *APIError
		if !errors.As(err, &apiErr) || apiErr.Status != http.StatusConflict || apiErr.Code != "dashboard_conflict" {
			return err
		}
		// The same status also covers the per-job limit, so check which one happened.
		existing, findErr := a.findDashboard(ctx, client, jobID, *name)
		if findErr != nil || existing == nil {
			return err
		}
		if *ifNotExists {
			return a.writeCreatedDashboard(format, *existing)
		}
		return &APIError{Status: apiErr.Status, Code: "dashboard_exists", Message: fmt.Sprintf("dashboard %q already exists in this job with ID %s; choose another --name or pass --if-not-exists", *name, existing.ID)}
	}
	created, err := decode[savedDashboard](resp)
	if err != nil {
		return err
	}
	result.fill(created)
	result.Active = !*noActivate
	return a.writeCreatedDashboard(format, result)
}

type savedDashboard struct {
	ID               string                `json:"id"`
	Name             string                `json:"name"`
	Widgets          []json.RawMessage     `json:"widgets"`
	MaterializedFrom *dashboardTemplateRef `json:"materialized_from"`
}

func (d *createdDashboard) fill(saved savedDashboard) {
	d.ID, d.Name, d.WidgetCount = saved.ID, saved.Name, len(saved.Widgets)
	if saved.MaterializedFrom != nil {
		d.TemplateID = saved.MaterializedFrom.TemplateID
	}
}

func (a *App) writeCreatedDashboard(format string, result createdDashboard) error {
	if format == "json" {
		return writeJSON(a.Out, result)
	}
	for _, warning := range result.Warnings {
		fmt.Fprintln(a.Err, "Warning:", warning)
	}
	action := "Created"
	if !result.Created {
		action = "Kept existing"
	}
	origin := ""
	if result.TemplateID != "" {
		origin = " from template " + result.TemplateID
	}
	_, err := fmt.Fprintf(a.Out, "%s\n%s dashboard %q with %d widgets%s\n", result.ID, action, result.Name, result.WidgetCount, origin)
	return err
}

func (a *App) findDashboard(ctx context.Context, client *Client, jobID, name string) (*createdDashboard, error) {
	list, err := fetchDashboards(ctx, client, jobID)
	if err != nil {
		return nil, err
	}
	for _, item := range list.Items {
		if item.Name != name {
			continue
		}
		resp, err := client.Do(ctx, http.MethodGet, dashboardsPath(jobID)+"/"+url.PathEscape(item.ID), nil)
		if err != nil {
			return nil, err
		}
		saved, err := decode[savedDashboard](resp)
		if err != nil {
			return nil, err
		}
		result := createdDashboard{JobID: jobID, Active: item.ID == list.ActiveID, Warnings: []string{}}
		result.fill(saved)
		return &result, nil
	}
	return nil, nil
}

func resolveTemplate(ctx context.Context, client *Client, jobID, templateID, attemptID string) (templateResolution, error) {
	var none templateResolution
	resp, err := client.Do(ctx, http.MethodGet, "/api/v1/dashboard/templates", nil)
	if err != nil {
		return none, err
	}
	catalog, err := decode[struct {
		Items []json.RawMessage `json:"items"`
	}](resp)
	if err != nil {
		return none, err
	}
	var template json.RawMessage
	known := make([]string, 0, len(catalog.Items))
	for _, item := range catalog.Items {
		var identity struct {
			ID string `json:"id"`
		}
		if json.Unmarshal(item, &identity) != nil {
			continue
		}
		known = append(known, identity.ID)
		if identity.ID == templateID {
			template = item
		}
	}
	if template == nil {
		return none, usagef("unknown template %q; available templates: %s", templateID, strings.Join(known, ", "))
	}
	resp, err = client.Do(ctx, http.MethodPost, "/api/v1/jobs/"+url.PathEscape(jobID)+"/dashboard/templates/resolve", map[string]any{"template": template, "attempt_id": attemptID})
	if err != nil {
		return none, err
	}
	resolution, err := decode[templateResolution](resp)
	if err != nil {
		return none, err
	}
	if resolution.Compatibility == "incompatible" || len(resolution.Widgets) == 0 {
		reason := resolution.FallbackReason
		if reason == "" {
			reason = "missing or ambiguous sources: " + strings.Join(unresolvedSlots(resolution), ", ")
		}
		return none, &APIError{Status: http.StatusConflict, Code: "template_incompatible", Message: fmt.Sprintf("template %q does not fit the data of this job (%s); run 'jobdock dashboards templates %s' to see the ones that do", templateID, reason, jobID)}
	}
	return resolution, nil
}

func unresolvedSlots(resolution templateResolution) []string {
	slots := []string{}
	for _, slot := range resolution.SlotResults {
		if slot.Status != "resolved" {
			slots = append(slots, fmt.Sprintf("%s/%s (%s)", slot.WidgetID, slot.SlotID, slot.Status))
		}
	}
	return slots
}

func (a *App) readDashboardConfig(path string) (*dashboardConfiguration, error) {
	var source io.Reader = a.In
	if path != "-" {
		file, err := os.Open(path)
		if err != nil {
			return nil, usagef("cannot read --config: %v", err)
		}
		defer file.Close()
		source = file
	}
	data, err := io.ReadAll(io.LimitReader(source, maxDashboardConfig+1))
	if err != nil {
		return nil, usagef("cannot read --config: %v", err)
	}
	if len(data) > maxDashboardConfig {
		return nil, usagef("--config must be smaller than 64 KiB")
	}
	// Other keys are ignored so the output of 'dashboards get' can be used as is.
	var config dashboardConfiguration
	if err = json.Unmarshal(data, &config); err != nil {
		return nil, usagef("--config is not valid JSON: %v", err)
	}
	if config.SchemaVersion == 0 || len(config.Widgets) == 0 || string(config.Widgets) == "null" {
		return nil, usagef("--config must contain schema_version and a widgets array")
	}
	if string(config.Appearance) == "null" {
		config.Appearance = nil
	}
	return &config, nil
}

func (a *App) listDashboards(ctx context.Context, client *Client, format string, args []string) error {
	if len(args) != 1 {
		return usagef("dashboards list requires one job ID")
	}
	list, err := fetchDashboards(ctx, client, args[0])
	if err != nil {
		return err
	}
	if format == "json" {
		return writeJSON(a.Out, list)
	}
	w := tabwriter.NewWriter(a.Out, 0, 4, 2, ' ', 0)
	fmt.Fprintln(w, "ID\tNAME\tACTIVE\tDEFAULT\tUPDATED")
	for _, item := range list.Items {
		fmt.Fprintf(w, "%s\t%s\t%t\t%t\t%s\n", item.ID, item.Name, item.ID == list.ActiveID, item.IsDefault, item.UpdatedAt.Format(time.RFC3339))
	}
	return w.Flush()
}

// getDashboard always prints JSON: its purpose is to feed 'create --config'.
func (a *App) getDashboard(ctx context.Context, client *Client, args []string) error {
	if len(args) != 2 {
		return usagef("dashboards get requires a job ID and a dashboard ID")
	}
	resp, err := client.Do(ctx, http.MethodGet, dashboardsPath(args[0])+"/"+url.PathEscape(args[1]), nil)
	if err != nil {
		return err
	}
	dashboard, err := decode[json.RawMessage](resp)
	if err != nil {
		return err
	}
	return writeJSON(a.Out, dashboard)
}

func (a *App) dashboardTemplates(ctx context.Context, client *Client, format string, args []string) error {
	if len(args) > 1 {
		return usagef("dashboards templates accepts at most one job ID")
	}
	resp, err := client.Do(ctx, http.MethodGet, "/api/v1/dashboard/templates", nil)
	if err != nil {
		return err
	}
	type entry struct {
		ID            string `json:"id"`
		Name          string `json:"name"`
		Category      string `json:"category"`
		Description   string `json:"description,omitempty"`
		Compatibility string `json:"compatibility,omitempty"`
	}
	catalog, err := decode[struct {
		Items []entry `json:"items"`
	}](resp)
	if err != nil {
		return err
	}
	if len(args) == 1 {
		if resp, err = client.Do(ctx, http.MethodGet, "/api/v1/jobs/"+url.PathEscape(args[0])+"/dashboard/templates/matches", nil); err != nil {
			return err
		}
		matches, err := decode[struct {
			Items []struct {
				TemplateID    string `json:"template_id"`
				Compatibility string `json:"compatibility"`
			} `json:"items"`
		}](resp)
		if err != nil {
			return err
		}
		compatibility := map[string]string{}
		for _, match := range matches.Items {
			compatibility[match.TemplateID] = match.Compatibility
		}
		for index := range catalog.Items {
			catalog.Items[index].Compatibility = compatibility[catalog.Items[index].ID]
		}
	}
	if format == "json" {
		return writeJSON(a.Out, catalog.Items)
	}
	w := tabwriter.NewWriter(a.Out, 0, 4, 2, ' ', 0)
	fmt.Fprintln(w, "ID\tNAME\tCATEGORY\tFITS JOB")
	for _, item := range catalog.Items {
		fits := item.Compatibility
		if fits == "" {
			fits = "-"
		}
		fmt.Fprintf(w, "%s\t%s\t%s\t%s\n", item.ID, item.Name, item.Category, fits)
	}
	return w.Flush()
}

func fetchDashboards(ctx context.Context, client *Client, jobID string) (dashboardList, error) {
	resp, err := client.Do(ctx, http.MethodGet, dashboardsPath(jobID), nil)
	if err != nil {
		return dashboardList{}, err
	}
	return decode[dashboardList](resp)
}

func dashboardsPath(jobID string) string {
	return "/api/v1/jobs/" + url.PathEscape(jobID) + "/dashboards"
}
