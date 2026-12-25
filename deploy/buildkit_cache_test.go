package deploy

import (
	"os"
	"strings"
	"testing"
)

// Development and release stacks must keep package downloads between builds; the
// daemon's own default evicts them as soon as they exceed 512 MB.
func TestBuildKitKeepsPackageCachesBetweenBuilds(t *testing.T) {
	for _, name := range []string{"docker-compose.yml", "docker-compose.release.yml.tmpl"} {
		content, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		for _, expected := range []string{
			`filters = ["type==exec.cachemount"]`,
			`maxUsedSpace = "$$((limit / 2))MB"`,
			`--config /tmp/buildkitd.toml`,
			`JOBDOCK_BUILD_CACHE_LIMIT_MB: "${JOBDOCK_BUILD_CACHE_LIMIT_MB:-20480}"`,
			`cpus: "${JOBDOCK_BUILD_CPU_LIMIT:-0}"`,
			`JOBDOCK_BUILD_COMPRESSION: "${JOBDOCK_BUILD_COMPRESSION:-}"`,
		} {
			if !strings.Contains(string(content), expected) {
				t.Errorf("%s is missing %s", name, expected)
			}
		}
	}
}
