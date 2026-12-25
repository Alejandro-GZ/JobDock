package builder

import (
	"encoding/json"
	"fmt"
	"regexp"
)

const uvVersion = "0.13.0"

// Only Railpack's generated requirements install is rewritten. Any other
// command, including customized pip flags, runs exactly as confirmed.
var requirementsInstall = regexp.MustCompile(`^pip install -r ([A-Za-z0-9._/-]+)$`)

// acceleratePythonInstall runs Railpack's requirements install through uv.
//
// uv does not read pip's configuration, so a project with a private index would
// resolve names against the wrong registry. The command therefore uses uv only
// when pip has no resolution settings, and pip remains the fallback for anything
// uv cannot install. uv itself lives outside the virtual environment, so it does
// not reach the runtime image.
func acceleratePythonInstall(plan []byte) ([]byte, bool, error) {
	var document map[string]json.RawMessage
	if err := json.Unmarshal(plan, &document); err != nil {
		return nil, false, fmt.Errorf("decode confirmed Railpack plan: %w", err)
	}
	var steps []map[string]json.RawMessage
	if len(document["steps"]) == 0 {
		return plan, false, nil
	}
	if err := json.Unmarshal(document["steps"], &steps); err != nil {
		return nil, false, fmt.Errorf("decode confirmed Railpack steps: %w", err)
	}
	changed := false
	for _, step := range steps {
		if len(step["commands"]) == 0 {
			continue
		}
		var commands []map[string]json.RawMessage
		if json.Unmarshal(step["commands"], &commands) != nil {
			continue // Shorthand string commands are user-authored.
		}
		stepChanged := false
		for _, command := range commands {
			var text string
			if json.Unmarshal(command["cmd"], &text) != nil {
				continue
			}
			match := requirementsInstall.FindStringSubmatch(text)
			if match == nil {
				continue
			}
			command["cmd"], _ = json.Marshal(fastInstallCommand(text, match[1]))
			if _, named := command["customName"]; !named {
				command["customName"], _ = json.Marshal(text + " (uv)")
			}
			stepChanged = true
		}
		if stepChanged {
			step["commands"], _ = json.Marshal(commands)
			changed = true
		}
	}
	if !changed {
		return plan, false, nil
	}
	document["steps"], _ = json.Marshal(steps)
	result, err := json.Marshal(document)
	return result, true, err
}

func fastInstallCommand(original, requirements string) string {
	return `if pip config list | grep -qvE "(cache-dir|default-timeout|disable-pip-version-check)="; then ` + original + `; ` +
		`elif pip install --quiet --target /tmp/jobdock-uv uv==` + uvVersion + ` && ` +
		`UV_CACHE_DIR="${PIP_CACHE_DIR:-/tmp/jobdock-uv-cache}/uv" UV_LINK_MODE=copy UV_HTTP_TIMEOUT=100 ` +
		`/tmp/jobdock-uv/bin/uv pip install --index-strategy unsafe-best-match -r ` + requirements + `; then :; ` +
		`else echo "uv could not install the requirements; retrying with pip" >&2; ` + original + `; fi`
}
