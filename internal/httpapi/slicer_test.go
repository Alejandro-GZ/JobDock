package httpapi

import "testing"

func TestSlicerConfiguration(t *testing.T) {
	table := dashboardWidgetSource{Kind: "table", Name: "predictions"}
	loss, accuracy := dashboardWidgetSource{Kind: "metric", Name: "loss"}, dashboardWidgetSource{Kind: "metric", Name: "accuracy"}
	for name, test := range map[string]struct {
		widget dashboardWidget
		valid  bool
	}{
		"empty":                 {dashboardWidget{}, true},
		"table column":          {dashboardWidget{Sources: []dashboardWidgetSource{table}, TableColumns: []string{"class"}}, true},
		"series":                {dashboardWidget{Sources: []dashboardWidgetSource{loss, accuracy}, SlicerDimension: "series"}, true},
		"step":                  {dashboardWidget{Sources: []dashboardWidgetSource{loss}, SlicerDimension: "step"}, true},
		"two columns":           {dashboardWidget{Sources: []dashboardWidgetSource{table}, TableColumns: []string{"class", "split"}}, false},
		"table and series":      {dashboardWidget{Sources: []dashboardWidgetSource{table, loss}}, false},
		"table by step":         {dashboardWidget{Sources: []dashboardWidgetSource{table}, SlicerDimension: "step"}, false},
		"column of a series":    {dashboardWidget{Sources: []dashboardWidgetSource{loss}, TableColumns: []string{"class"}}, false},
		"unknown dimension":     {dashboardWidget{SlicerDimension: "node"}, false},
		"incompatible source":   {dashboardWidget{Sources: []dashboardWidgetSource{{Kind: "matrix", Name: "confusion"}}}, false},
		"dimension on a widget": {dashboardWidget{Type: "lineplot", SlicerDimension: "step"}, false},
	} {
		widget := test.widget
		widget.ID, widget.Size = "slicer", dashboardWidgetSize{Columns: 3, Rows: 3}
		if widget.Type == "" {
			widget.Type = "slicer"
		}
		if err := validateDashboardConfig(dashboardConfig{Widgets: []dashboardWidget{widget}}); (err == nil) != test.valid {
			t.Errorf("%s: %v", name, err)
		}
	}
}
