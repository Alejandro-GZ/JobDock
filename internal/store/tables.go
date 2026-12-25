package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jobdock/jobdock/internal/domain"
)

type TableQuery struct {
	After, Offset int64
	Limit         int
	SortBy, Order string
	Filters       map[string]string
	Search        map[string]string // case-insensitive substrings by column
	AbsoluteSort  bool
	Sample        bool
	Selection     TableSelection
}

// TableSelection is a dashboard's shared filter. Values of one column are
// alternatives, columns and ranges are combined with AND, and columns a table
// does not have are ignored, so one selection can be sent to every table.
type TableSelection struct {
	Values map[string][]string
	Ranges map[string]NumericRange
}

type NumericRange struct{ Min, Max *float64 }

// where returns the SQL conditions for the known columns and their names.
func (selection TableSelection) where(types map[string]string) (string, []any, []string) {
	clause, args, applied := "", []any{}, []string{}
	for column, values := range selection.Values {
		if types[column] == "" || len(values) == 0 {
			continue
		}
		clause += ` AND CAST(json_extract(record_json, ?) AS TEXT) IN (?` + strings.Repeat(",?", len(values)-1) + `)`
		args = append(args, tableColumnPath(column))
		for _, value := range values {
			args = append(args, tableFilterText(types[column], value))
		}
		applied = append(applied, column)
	}
	for column, bounds := range selection.Ranges {
		if types[column] != "number" && types[column] != "integer" {
			continue
		}
		if bounds.Min != nil {
			clause += ` AND json_extract(record_json, ?)>=?`
			args = append(args, tableColumnPath(column), *bounds.Min)
		}
		if bounds.Max != nil {
			clause += ` AND json_extract(record_json, ?)<=?`
			args = append(args, tableColumnPath(column), *bounds.Max)
		}
		if !slices.Contains(applied, column) {
			applied = append(applied, column)
		}
	}
	slices.Sort(applied)
	return clause, args, applied
}

func tableColumnPath(column string) string {
	return `$."` + strings.ReplaceAll(column, `"`, `\"`) + `"`
}

// tableFilterText matches how SQLite renders a JSON value as text.
func tableFilterText(kind, value string) string {
	if kind == "boolean" {
		if strings.EqualFold(value, "true") {
			return "1"
		} else if strings.EqualFold(value, "false") {
			return "0"
		}
	}
	return value
}

// TableValues lists the most frequent values of a column and its numeric range.
func (s *Store) TableValues(ctx context.Context, jobID, attemptID, name, column string, limit int, selection TableSelection) (domain.TableValues, error) {
	result := domain.TableValues{AttemptID: attemptID, Name: name, Column: column, Items: []domain.TableValue{}}
	var raw string
	if err := s.db.QueryRowContext(ctx, `SELECT columns_json FROM job_table_descriptors WHERE job_id=? AND attempt_id=? AND name=?`, jobID, attemptID, name).Scan(&raw); err != nil {
		return result, mapNoRows(err)
	}
	var columns []domain.TableColumn
	_ = json.Unmarshal([]byte(raw), &columns)
	types := map[string]string{}
	for _, item := range columns {
		types[item.Name] = item.Type
	}
	if result.Type = types[column]; result.Type == "" {
		return result, fmt.Errorf("unknown table column")
	}
	clause, filterArgs, _ := selection.where(types)
	from := ` FROM job_table_rows WHERE job_id=? AND attempt_id=? AND name=? AND json_extract(record_json, ?) IS NOT NULL` + clause
	path := tableColumnPath(column)
	args := append([]any{jobID, attemptID, name, path}, filterArgs...)
	if result.Type == "number" || result.Type == "integer" {
		var minimum, maximum sql.NullFloat64
		if err := s.db.QueryRowContext(ctx, `SELECT MIN(json_extract(record_json, ?)),MAX(json_extract(record_json, ?))`+from, append([]any{path, path}, args...)...).Scan(&minimum, &maximum); err != nil {
			return result, err
		}
		if minimum.Valid && maximum.Valid {
			result.Min, result.Max = &minimum.Float64, &maximum.Float64
		}
		return result, nil
	}
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(DISTINCT CAST(json_extract(record_json, ?) AS TEXT))`+from, append([]any{path}, args...)...).Scan(&result.Total); err != nil {
		return result, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT CAST(json_extract(record_json, ?) AS TEXT) AS value,COUNT(*) AS amount`+from+` GROUP BY value ORDER BY amount DESC,value ASC LIMIT ?`, append(append([]any{path}, args...), limit)...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var item domain.TableValue
		if err = rows.Scan(&item.Value, &item.Count); err != nil {
			return result, err
		}
		if result.Type == "boolean" {
			item.Value = map[string]string{"1": "true", "0": "false"}[item.Value]
		}
		result.Items = append(result.Items, item)
	}
	return result, rows.Err()
}

func (s *Store) AppendTable(ctx context.Context, item domain.TableObservation) error {
	columns, _ := json.Marshal(item.Columns)
	tags, _ := json.Marshal(item.Tags)
	metadata, _ := json.Marshal(item.Metadata)
	captured := time.Now().UTC()
	if item.CapturedAt != nil {
		captured = item.CapturedAt.UTC()
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = ensureDeclaredSourceType(ctx, tx, item.AttemptID, item.Name, "table"); err != nil {
		return err
	}
	var currentSubtype, currentColumns, currentTags, currentMetadata sql.NullString
	err = tx.QueryRowContext(ctx, `SELECT subtype,columns_json,tags_json,metadata_json FROM job_table_descriptors WHERE attempt_id=? AND name=?`, item.AttemptID, item.Name).Scan(&currentSubtype, &currentColumns, &currentTags, &currentMetadata)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err == nil && (currentSubtype.String != item.Subtype || currentColumns.String != string(columns) || currentTags.Valid != (len(item.Tags) > 0) || currentTags.Valid && currentTags.String != string(tags) || currentMetadata.Valid != (len(item.Metadata) > 0) || currentMetadata.Valid && currentMetadata.String != string(metadata)) {
		return ErrObservableDeclarationConflict
	}
	now := captured.UnixMilli()
	if _, err = tx.ExecContext(ctx, `INSERT INTO job_table_descriptors(job_id,attempt_id,name,subtype,columns_json,tags_json,metadata_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(attempt_id,name) DO UPDATE SET updated_at=excluded.updated_at`, item.JobID, item.AttemptID, item.Name, item.Subtype, columns, nullableJSON(tags, len(item.Tags)), nullableJSON(metadata, len(item.Metadata)), now, now); err != nil {
		return mapConstraint(err)
	}
	if item.Replace || item.Subtype == "categorical" || item.Subtype == "hierarchy" || item.Subtype == "waterfall" {
		if _, err = tx.ExecContext(ctx, `DELETE FROM job_table_rows WHERE job_id=? AND attempt_id=? AND name=?`, item.JobID, item.AttemptID, item.Name); err != nil {
			return err
		}
	}
	statement, err := tx.PrepareContext(ctx, `INSERT INTO job_table_rows(job_id,attempt_id,name,step,captured_at,record_json) VALUES(?,?,?,?,?,?)`)
	if err != nil {
		return err
	}
	defer statement.Close()
	for _, record := range item.Rows {
		encoded, marshalErr := json.Marshal(record)
		if marshalErr != nil {
			return marshalErr
		}
		if _, err = statement.ExecContext(ctx, item.JobID, item.AttemptID, item.Name, item.Step, now, encoded); err != nil {
			return mapConstraint(err)
		}
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO job_rich_observable_descriptors(job_id,attempt_id,kind,name,created_at,updated_at,subtype,tags_json,metadata_json) VALUES(?,?,'table',?,?,?,?,?,?) ON CONFLICT(job_id,attempt_id,kind,name) DO UPDATE SET updated_at=excluded.updated_at`, item.JobID, item.AttemptID, item.Name, now, now, item.Subtype, nullableJSON(tags, len(item.Tags)), nullableJSON(metadata, len(item.Metadata))); err != nil {
		return mapConstraint(err)
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO job_observation_updates(job_id,attempt_id,kind,observed_at) VALUES(?,?,'table',?)`, item.JobID, item.AttemptID, now); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) Table(ctx context.Context, jobID, attemptID, name string, query TableQuery) (domain.TablePage, error) {
	page := domain.TablePage{AttemptID: attemptID, Name: name, Items: []domain.TableRow{}}
	var columns, tags, metadata sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT subtype,columns_json,tags_json,metadata_json FROM job_table_descriptors WHERE job_id=? AND attempt_id=? AND name=?`, jobID, attemptID, name).Scan(&page.Subtype, &columns, &tags, &metadata); err != nil {
		return page, mapNoRows(err)
	}
	_ = json.Unmarshal([]byte(columns.String), &page.Columns)
	if tags.Valid {
		_ = json.Unmarshal([]byte(tags.String), &page.Tags)
	}
	if metadata.Valid {
		_ = json.Unmarshal([]byte(metadata.String), &page.Metadata)
	}
	columnSet := map[string]bool{}
	columnTypes := map[string]string{}
	for _, column := range page.Columns {
		columnSet[column.Name] = true
		columnTypes[column.Name] = column.Type
	}
	if query.SortBy != "" && !columnSet[query.SortBy] {
		return page, fmt.Errorf("unknown table sort column")
	}
	if query.AbsoluteSort && (query.SortBy == "" || columnTypes[query.SortBy] != "number" && columnTypes[query.SortBy] != "integer") {
		return page, fmt.Errorf("absolute table sorting requires a numeric sort column")
	}
	for column := range query.Filters {
		if !columnSet[column] {
			return page, fmt.Errorf("unknown table filter column")
		}
	}
	for column := range query.Search {
		if !columnSet[column] {
			return page, fmt.Errorf("unknown table filter column")
		}
	}
	where := `job_id=? AND attempt_id=? AND name=?`
	args := []any{jobID, attemptID, name}
	if query.After > 0 {
		where += ` AND id>?`
		args = append(args, query.After)
	}
	for column, value := range query.Filters {
		where += ` AND CAST(json_extract(record_json, ?) AS TEXT)=?`
		args = append(args, tableColumnPath(column), tableFilterText(columnTypes[column], value))
	}
	for column, value := range query.Search {
		text := `CAST(json_extract(record_json, ?) AS TEXT)`
		if columnTypes[column] == "boolean" {
			text = `CASE json_extract(record_json, ?) WHEN 1 THEN 'true' WHEN 0 THEN 'false' END`
		}
		where += ` AND instr(lower(` + text + `),lower(?))>0`
		args = append(args, tableColumnPath(column), value)
	}
	clause, selectionArgs, applied := query.Selection.where(columnTypes)
	where, args, page.FilteredBy = where+clause, append(args, selectionArgs...), applied
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM job_table_rows WHERE `+where, args...).Scan(&page.Total); err != nil {
		return page, err
	}
	order := `id ASC`
	if query.SortBy != "" {
		direction := `ASC`
		if query.Order == "desc" {
			direction = `DESC`
		}
		order = `json_extract(record_json, '$."` + strings.ReplaceAll(query.SortBy, `"`, `\"`) + `"') ` + direction + `,id ` + direction
	}
	if query.AbsoluteSort {
		direction := `ASC`
		if query.Order == "desc" {
			direction = `DESC`
		}
		order = `ABS(CAST(json_extract(record_json, '$."` + strings.ReplaceAll(query.SortBy, `"`, `\"`) + `"') AS REAL)) ` + direction + `,id ` + direction
	}
	rowArgs := append(append([]any{}, args...), query.Limit, query.Offset)
	statement := `SELECT id,step,captured_at,record_json FROM job_table_rows WHERE ` + where + ` ORDER BY ` + order + ` LIMIT ? OFFSET ?`
	if query.Sample {
		// Curves are drawn in row order, so a sample keeps it, and both ends.
		statement = `WITH matched AS (SELECT id FROM job_table_rows WHERE ` + where + `), picked AS (SELECT id FROM matched ORDER BY id IN ((SELECT MIN(id) FROM matched),(SELECT MAX(id) FROM matched)) DESC,((id * 1103515245 + 12345) & 2147483647) LIMIT ? OFFSET ?)
			SELECT id,step,captured_at,record_json FROM job_table_rows WHERE id IN (SELECT id FROM picked) ORDER BY ` + order
	}
	rows, err := s.db.QueryContext(ctx, statement, rowArgs...)
	if err != nil {
		return page, err
	}
	defer rows.Close()
	for rows.Next() {
		var item domain.TableRow
		var step sql.NullInt64
		var captured int64
		var record string
		if err = rows.Scan(&item.Cursor, &step, &captured, &record); err != nil {
			return page, err
		}
		if step.Valid {
			item.Step = &step.Int64
		}
		item.CapturedAt = time.UnixMilli(captured).UTC()
		_ = json.Unmarshal([]byte(record), &item.Values)
		page.Items = append(page.Items, item)
	}
	if err = rows.Err(); err != nil {
		return page, err
	}
	if len(page.Items) == query.Limit && query.SortBy == "" {
		next := page.Items[len(page.Items)-1].Cursor
		page.Next = &next
	}
	return page, nil
}

func mapNoRows(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
