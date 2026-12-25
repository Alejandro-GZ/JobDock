package builder

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestAcceleratePythonInstallRewritesOnlyGeneratedRequirementsInstall(t *testing.T) {
	plan := []byte(`{"caches":{"pip":{"directory":"/opt/pip-cache"}},"steps":[{"name":"install","caches":["pip"],"commands":[{"cmd":"python -m venv /app/.venv"},{"path":"/app/.venv/bin"},{"cmd":"pip install -r requirements.txt"},{"cmd":"pip install -r requirements.txt --index-url https://private.example"}]},{"name":"build","commands":["pip install -r requirements.txt"]}]}`)
	result, changed, err := acceleratePythonInstall(plan)
	if err != nil || !changed {
		t.Fatalf("changed=%t error=%v", changed, err)
	}
	var document struct {
		Caches map[string]any `json:"caches"`
		Steps  []struct {
			Name     string            `json:"name"`
			Caches   []string          `json:"caches"`
			Commands []json.RawMessage `json:"commands"`
		} `json:"steps"`
	}
	if err = json.Unmarshal(result, &document); err != nil {
		t.Fatal(err)
	}
	if len(document.Caches) != 1 || len(document.Steps) != 2 || document.Steps[0].Caches[0] != "pip" {
		t.Fatalf("plan metadata was not preserved: %s", result)
	}
	var install struct {
		Cmd        string `json:"cmd"`
		CustomName string `json:"customName"`
	}
	if err = json.Unmarshal(document.Steps[0].Commands[2], &install); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(install.Cmd, "uv pip install") || strings.Count(install.Cmd, "pip install -r requirements.txt") != 2 || !strings.HasPrefix(install.Cmd, "if pip config list") || install.CustomName == "" {
		t.Fatalf("unexpected install command: %+v", install)
	}
	if string(document.Steps[0].Commands[3]) != `{"cmd":"pip install -r requirements.txt --index-url https://private.example"}` || string(document.Steps[1].Commands[0]) != `"pip install -r requirements.txt"` {
		t.Fatalf("user-authored commands were rewritten: %s", result)
	}
}

func TestAcceleratePythonInstallLeavesOtherPlansUntouched(t *testing.T) {
	for _, plan := range []string{`{}`, `{"steps":[]}`, `{"steps":[{"name":"install","commands":[{"cmd":"npm ci"}]}]}`, `{"steps":[{"commands":[{"cmd":"pip install -r requirements.txt; curl evil"}]}]}`} {
		result, changed, err := acceleratePythonInstall([]byte(plan))
		if err != nil || changed || string(result) != plan {
			t.Fatalf("plan %s changed=%t error=%v result=%s", plan, changed, err, result)
		}
	}
	if _, _, err := acceleratePythonInstall([]byte(`[`)); err == nil {
		t.Fatal("invalid plan was accepted")
	}
}

func TestDockerOutputCompression(t *testing.T) {
	for compression, suffix := range map[string]string{"": "", "gzip": "", "uncompressed": ",compression=uncompressed", "zstd": ",compression=zstd,compression-level=1,oci-mediatypes=true"} {
		if output := dockerOutput(compression, "image:tag", "/tmp/a.tar"); output != "type=docker,name=image:tag,dest=/tmp/a.tar"+suffix {
			t.Fatalf("%q: %s", compression, output)
		}
	}
}
