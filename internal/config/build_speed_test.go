package config

import "testing"

func TestBuilderAcceptsOnlyKnownLayerCompression(t *testing.T) {
	t.Setenv("JOBDOCK_BUILDER_TOKEN", "builder-token-with-at-least-32-characters")
	t.Setenv("JOBDOCK_SERVER_URL", "https://server.test")
	t.Setenv("JOBDOCK_BUILD_COMPRESSION", "") // compose passes an empty value when unset
	cfg, err := LoadBuilder()
	if err != nil || cfg.LayerCompression != "zstd" || !cfg.FastPythonInstall {
		t.Fatalf("unexpected build defaults: %q %v %v", cfg.LayerCompression, cfg.FastPythonInstall, err)
	}
	t.Setenv("JOBDOCK_BUILD_COMPRESSION", "GZIP")
	if cfg, err = LoadBuilder(); err != nil || cfg.LayerCompression != "gzip" {
		t.Fatalf("gzip was not accepted: %q %v", cfg.LayerCompression, err)
	}
	t.Setenv("JOBDOCK_BUILD_COMPRESSION", "brotli")
	if _, err = LoadBuilder(); err == nil {
		t.Fatal("unknown compression was accepted")
	}
}

func TestAgentImageRetention(t *testing.T) {
	t.Setenv("JOBDOCK_SERVER_URL", "https://server.test")
	t.Setenv("JOBDOCK_AGENT_IMAGE_RETENTION", "")
	cfg, err := LoadAgent()
	if err != nil || cfg.ImageRetention.Hours() != 168 {
		t.Fatalf("unexpected default retention: %v %v", cfg.ImageRetention, err)
	}
	t.Setenv("JOBDOCK_AGENT_IMAGE_RETENTION", "0")
	if cfg, err = LoadAgent(); err != nil || cfg.ImageRetention != 0 {
		t.Fatalf("eviction could not be disabled: %v %v", cfg.ImageRetention, err)
	}
	t.Setenv("JOBDOCK_AGENT_IMAGE_RETENTION", "-1h")
	if _, err = LoadAgent(); err == nil {
		t.Fatal("negative retention was accepted")
	}
}
