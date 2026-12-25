// Command pullbench measures where image pulls from a local OCI registry spend
// their time. It starts a disposable Docker daemon with its own registry, so it
// never touches images, containers or caches of the host daemon.
//
//	go run ./tests/pullbench -runs 8
package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"math/big"
	mathrand "math/rand/v2"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jobdock/jobdock/internal/dockerengine"
)

const sandbox = "jobdock-pullbench"

var (
	runs       = flag.Int("runs", 8, "measurements per method and scenario")
	image      = flag.String("docker-image", "docker:28-dind", "Docker-in-Docker image used as the disposable node")
	containerd = flag.Bool("containerd-store", false, "use the containerd image store instead of overlay2")
	only       = flag.String("only", "", "run only scenarios whose name contains this text")
	inside     = flag.Bool("inside", false, "internal: run inside the disposable node")
)

func main() {
	flag.Parse()
	log.SetFlags(log.Ltime)
	run := orchestrate
	if *inside {
		run = measure
	}
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func orchestrate() (err error) {
	directory, err := os.MkdirTemp("", "pullbench-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(directory)
	binary := filepath.Join(directory, "pullbench")
	build := exec.Command("go", "build", "-o", binary, "./tests/pullbench")
	build.Env = append(os.Environ(), "GOOS=linux", "CGO_ENABLED=0")
	build.Stderr = os.Stderr
	if err = build.Run(); err != nil {
		return fmt.Errorf("build linux binary (run from the repository root): %w", err)
	}
	args := []string{"run", "-d", "--rm", "--privileged", "--name", sandbox, "-e", "DOCKER_TLS_CERTDIR=", *image, "--insecure-registry=0.0.0.0/0"}
	if *containerd {
		args = append(args, "--feature=containerd-snapshotter=true")
	}
	if err = command("docker", args...); err != nil {
		return err
	}
	defer func() { err = errors.Join(err, command("docker", "rm", "-f", "-v", sandbox)) }()
	for attempt := 0; exec.Command("docker", "exec", sandbox, "docker", "info").Run() != nil; attempt++ {
		if attempt == 60 {
			return errors.New("the disposable Docker daemon did not start")
		}
		time.Sleep(time.Second)
	}
	if err = command("docker", "cp", binary, sandbox+":/pullbench"); err != nil {
		return err
	}
	process := exec.Command("docker", "exec", sandbox, "/pullbench", "-inside", "-runs", strconv.Itoa(*runs), "-only", *only)
	process.Stdout, process.Stderr = os.Stdout, os.Stderr
	return process.Run()
}

type payload struct {
	name          string
	layers, files int // files per layer
	megabytes     int // uncompressed, whole image
}

var payloads = map[string]payload{
	"small":       {"small", 2, 1, 20},
	"one-layer":   {"one-layer", 1, 4, 600},
	"many-layers": {"many-layers", 12, 1, 600},
	"many-files":  {"many-files", 4, 5000, 600},
}

type scenario struct {
	name, payload string
	link          link
	parallel      int
}

type link struct {
	megabits int // 0 is unlimited
	tls      bool
	latency  time.Duration
}

var scenarios = []scenario{
	{"small, local", "small", link{}, 1},
	{"one layer, local", "one-layer", link{}, 1},
	{"12 layers, local", "many-layers", link{}, 1},
	{"20k files, local", "many-files", link{}, 1},
	{"12 layers, local TLS", "many-layers", link{tls: true}, 1},
	{"12 layers, 1 Gbit/s", "many-layers", link{megabits: 1000, latency: time.Millisecond}, 1},
	{"12 layers, 100 Mbit/s", "many-layers", link{megabits: 100, latency: 5 * time.Millisecond}, 1},
	{"12 layers + 20k files at once, local", "many-layers", link{}, 2},
}

type sample struct {
	total                time.Duration
	stats                dockerengine.PullStats
	nodeCPU, registryCPU time.Duration
	written              int64
}

func measure() error {
	registryID, err := startRegistry()
	if err != nil {
		return err
	}
	client := dockerengine.New("/var/run/docker.sock")
	driver, _ := output("docker", "info", "--format", "{{.Driver}} {{.ServerVersion}}, {{.NCPU}} CPUs")
	fmt.Printf("Docker: %s; %d runs per method\n\n", driver, *runs)
	fmt.Println("Times are p50/p95 in ms. Phases come from the JobDock pull and overlap. CPU and disk are per pull (p50).")
	fmt.Println()
	fmt.Println("| Scenario | Size | docker pull | JobDock pull | resolve | download | extract | after last byte | warm docker | warm JobDock | MB/s | node CPU s | registry CPU s | disk MB |")
	fmt.Println("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
	pushed := map[string]bool{}
	for index, item := range scenarios {
		if *only != "" && !strings.Contains(item.name, *only) {
			continue
		}
		names := []string{item.payload}
		if item.parallel == 2 {
			names = append(names, "many-files")
		}
		for _, name := range names {
			if !pushed[name] {
				if err = push(payloads[name]); err != nil {
					return fmt.Errorf("prepare %s: %w", name, err)
				}
				pushed[name] = true
			}
		}
		address := "127.0.0.1:5000"
		if item.link != (link{}) {
			address = fmt.Sprintf("127.0.0.1:%d", 5100+index)
			if err = shape(address, item.link); err != nil {
				return err
			}
		}
		references := []string{}
		for _, name := range names {
			references = append(references, address+"/"+name+":latest")
		}
		if err = report(client, item, references, registryID); err != nil {
			return fmt.Errorf("%s: %w", item.name, err)
		}
	}
	if *only != "" {
		return nil
	}
	fmt.Println()
	fmt.Println("Each stage alone, one layer at a time (p50 ms):")
	fmt.Println()
	fmt.Println("| Image | read blobs | sha256 | gunzip, 1 thread | unpigz | untar to disk |")
	fmt.Println("| --- | ---: | ---: | ---: | ---: | ---: |")
	for _, name := range []string{"one-layer", "many-layers", "many-files"} {
		if err = stages(name); err != nil {
			return fmt.Errorf("stages of %s: %w", name, err)
		}
	}
	return nil
}

// stages times the work a pull has to do with every layer, without Docker.
func stages(name string) error {
	layers, err := manifestLayers(name)
	if err != nil {
		return err
	}
	directory, err := os.MkdirTemp("/var/lib/docker", "stages")
	if err != nil {
		return err
	}
	defer os.RemoveAll(directory)
	steps := []string{
		"wget -q -O blob.gz http://127.0.0.1:5000/v2/" + name + "/blobs/%s",
		"sha256sum blob.gz",
		"gzip -dc blob.gz >/dev/null",
		"unpigz -c blob.gz >/dev/null",
		"rm -rf root && mkdir root && tar -xf layer.tar -C root",
	}
	totals := make([][]sample, len(steps))
	for range min(*runs, 5) {
		times := make([]time.Duration, len(steps))
		for _, layer := range layers {
			for index, step := range steps {
				if index == len(steps)-1 {
					if err = shell(directory, "unpigz -c blob.gz >layer.tar"); err != nil {
						return err
					}
				} else if index == 0 {
					step = fmt.Sprintf(step, layer.Digest)
				}
				started := time.Now()
				if err = shell(directory, step); err != nil {
					return err
				}
				times[index] += time.Since(started)
			}
		}
		for index := range steps {
			totals[index] = append(totals[index], sample{total: times[index]})
		}
	}
	fmt.Printf("| %s |", name)
	for _, samples := range totals {
		fmt.Printf(" %.0f |", percentile(samples, .5, func(s sample) float64 { return ms(s.total) }))
	}
	fmt.Println()
	return nil
}

func shell(directory, script string) error {
	process := exec.Command("sh", "-c", script)
	process.Dir = directory
	if data, err := process.CombinedOutput(); err != nil {
		return fmt.Errorf("%s: %w: %s", script, err, data)
	}
	return nil
}

func report(client *dockerengine.Client, item scenario, references []string, registryID string) error {
	ctx := context.Background()
	viaCLI := func(reference string) (dockerengine.PullStats, error) {
		return dockerengine.PullStats{}, exec.Command("docker", "pull", "-q", reference).Run()
	}
	viaAgent := func(reference string) (dockerengine.PullStats, error) { return client.Pull(ctx, reference, "") }
	once := func(pull func(string) (dockerengine.PullStats, error)) (sample, error) {
		var result sample
		node, registry, written := usage(registryID)
		started, failures := time.Now(), make([]error, len(references))
		var group sync.WaitGroup
		for index, reference := range references {
			group.Add(1)
			go func() {
				defer group.Done()
				stats, err := pull(reference)
				if failures[index] = err; index == 0 {
					result.stats = stats
				}
			}()
		}
		group.Wait()
		result.total = time.Since(started)
		_ = exec.Command("sync").Run() // Attribute buffered writes to this pull.
		nodeAfter, registryAfter, writtenAfter := usage(registryID)
		result.registryCPU = registryAfter - registry
		result.nodeCPU, result.written = nodeAfter-node-result.registryCPU, writtenAfter-written
		return result, errors.Join(failures...)
	}
	var cold, warm [2][]sample
	for run := 0; run <= *runs; run++ {
		methods := []int{0, 1}
		if run%2 == 1 { // Alternate the order so neither method always goes first.
			slices.Reverse(methods)
		}
		for _, method := range methods {
			pull := []func(string) (dockerengine.PullStats, error){viaCLI, viaAgent}[method]
			for _, reference := range references {
				_ = exec.Command("docker", "rmi", "-f", reference).Run()
			}
			_ = exec.Command("sync").Run()
			first, err := once(pull)
			if err != nil {
				return err
			}
			second, err := once(pull)
			if err != nil {
				return err
			}
			if method == 1 && (first.stats.Cache != "miss" || second.stats.Cache != "hit") {
				return fmt.Errorf("unexpected cache state: cold %s, warm %s", first.stats, second.stats)
			}
			if run > 0 { // The first round only fills the registry's page cache.
				cold[method], warm[method] = append(cold[method], first), append(warm[method], second)
			}
		}
	}
	// A second address for the same image would otherwise find its layers.
	for _, reference := range references {
		_ = exec.Command("docker", "rmi", "-f", reference).Run()
	}
	var size int64
	for _, reference := range references {
		layers, err := manifestLayers(imageName(reference))
		if err != nil {
			return err
		}
		for _, layer := range layers {
			size += layer.Size
		}
	}
	total := func(s sample) float64 { return ms(s.total) }
	phase := func(pick func(dockerengine.PullStats) int64) func(sample) float64 {
		return func(s sample) float64 { return float64(pick(s.stats)) }
	}
	agent := cold[1]
	fmt.Printf("| %s | %.0f MB | %s | %s | %s | %s | %s | %s | %s | %s | %.0f | %.1f | %.1f | %.0f |\n", item.name, float64(size)/1e6,
		both(cold[0], total), both(agent, total),
		both(agent, phase(func(s dockerengine.PullStats) int64 { return s.ResolveMS })),
		both(agent, phase(func(s dockerengine.PullStats) int64 { return s.DownloadMS })),
		both(agent, phase(func(s dockerengine.PullStats) int64 { return s.ExtractMS })),
		both(agent, phase(func(s dockerengine.PullStats) int64 { return s.UnpackTailMS })),
		both(warm[0], total), both(warm[1], total),
		float64(size)/1e6/(percentile(agent, .5, total)/1000),
		percentile(agent, .5, func(s sample) float64 { return s.nodeCPU.Seconds() }),
		percentile(agent, .5, func(s sample) float64 { return s.registryCPU.Seconds() }),
		percentile(agent, .5, func(s sample) float64 { return float64(s.written) / 1e6 }))
	return nil
}

func ms(d time.Duration) float64 { return float64(d) / float64(time.Millisecond) }

func both(samples []sample, value func(sample) float64) string {
	return fmt.Sprintf("%.0f/%.0f", percentile(samples, .5, value), percentile(samples, .95, value))
}

// percentile uses the nearest rank, so with few runs p95 is the slowest one.
func percentile(samples []sample, rank float64, value func(sample) float64) float64 {
	values := make([]float64, len(samples))
	for index, item := range samples {
		values[index] = value(item)
	}
	slices.Sort(values)
	return values[max(0, int(float64(len(values))*rank+.9999)-1)]
}

func startRegistry() (string, error) {
	if err := command("docker", "run", "-d", "--name", "registry", "--network", "host", "registry:2"); err != nil {
		return "", err
	}
	for attempt := 0; attempt < 30; attempt++ {
		if response, err := http.Get("http://127.0.0.1:5000/v2/"); err == nil {
			response.Body.Close()
			return output("docker", "inspect", "--format", "{{.Id}}", "registry")
		}
		time.Sleep(time.Second)
	}
	return "", errors.New("the registry did not start")
}

// push builds an image whose content compresses to roughly half its size, like
// typical Python and native library layers.
func push(item payload) error {
	directory, err := os.MkdirTemp("", item.name)
	if err != nil {
		return err
	}
	defer os.RemoveAll(directory)
	dockerfile := "FROM scratch\n"
	source := mathrand.NewChaCha8([32]byte{byte(len(item.name)), byte(item.layers)})
	size := item.megabytes << 20 / item.layers / item.files
	for layer := range item.layers {
		root := filepath.Join(directory, strconv.Itoa(layer))
		for file := range item.files {
			path := filepath.Join(root, strconv.Itoa(file/100), strconv.Itoa(file))
			if err = os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				return err
			}
			data := make([]byte, size)
			for offset := 0; offset < size; offset += 128 {
				_, _ = source.Read(data[offset:min(offset+64, size)])
			}
			if err = os.WriteFile(path, data, 0o644); err != nil {
				return err
			}
		}
		dockerfile += fmt.Sprintf("COPY %d /%d\n", layer, layer)
	}
	if err = os.WriteFile(filepath.Join(directory, "Dockerfile"), []byte(dockerfile), 0o644); err != nil {
		return err
	}
	reference := "127.0.0.1:5000/" + item.name + ":latest"
	if err = command("docker", "build", "-q", "-t", reference, directory); err != nil {
		return err
	}
	if err = command("docker", "push", "-q", reference); err != nil {
		return err
	}
	// Remove the build cache too, or its layers would turn cold pulls into hits.
	return errors.Join(command("docker", "rmi", "-f", reference), command("docker", "builder", "prune", "-af"))
}

type blob struct {
	Digest string
	Size   int64
}

func imageName(reference string) string {
	return strings.TrimSuffix(reference[strings.Index(reference, "/")+1:], ":latest")
}

func manifestLayers(name string) ([]blob, error) {
	for reference := "latest"; ; {
		request, err := http.NewRequest(http.MethodGet, "http://127.0.0.1:5000/v2/"+name+"/manifests/"+reference, nil)
		if err != nil {
			return nil, err
		}
		request.Header.Set("Accept", "application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.oci.image.index.v1+json")
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			return nil, err
		}
		var manifest struct{ Layers, Manifests []blob }
		err = json.NewDecoder(response.Body).Decode(&manifest)
		response.Body.Close()
		if err != nil {
			return nil, err
		}
		if len(manifest.Manifests) == 0 {
			return manifest.Layers, nil
		}
		reference = manifest.Manifests[0].Digest
	}
}

// shape exposes the registry through a proxy that limits the shared bandwidth
// and adds latency to every request, optionally over TLS.
func shape(address string, settings link) error {
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return err
	}
	target, _ := url.Parse("http://127.0.0.1:5000")
	proxy := httputil.NewSingleHostReverseProxy(target)
	limiter := &bucket{bytesPerSecond: float64(settings.megabits) * 1e6 / 8}
	proxy.ModifyResponse = func(response *http.Response) error {
		response.Body = &limitedBody{response.Body, limiter}
		return nil
	}
	server := &http.Server{ErrorLog: log.New(io.Discard, "", 0), Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(settings.latency)
		proxy.ServeHTTP(w, r)
	})}
	if settings.tls {
		certificate, err := selfSigned()
		if err != nil {
			return err
		}
		server.TLSConfig = &tls.Config{Certificates: []tls.Certificate{certificate}}
		go func() { _ = server.ServeTLS(listener, "", "") }()
		return nil
	}
	go func() { _ = server.Serve(listener) }()
	return nil
}

type bucket struct {
	mu             sync.Mutex
	next           time.Time
	bytesPerSecond float64
}

func (b *bucket) wait(count int) {
	if b.bytesPerSecond == 0 {
		return
	}
	b.mu.Lock()
	if now := time.Now(); b.next.Before(now) {
		b.next = now
	}
	b.next = b.next.Add(time.Duration(float64(count) / b.bytesPerSecond * float64(time.Second)))
	until := b.next
	b.mu.Unlock()
	time.Sleep(time.Until(until))
}

type limitedBody struct {
	io.ReadCloser
	limiter *bucket
}

func (b *limitedBody) Read(data []byte) (int, error) {
	count, err := b.ReadCloser.Read(data)
	b.limiter.wait(count)
	return count, err
}

func selfSigned() (tls.Certificate, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return tls.Certificate{}, err
	}
	template := &x509.Certificate{SerialNumber: big.NewInt(1), NotAfter: time.Now().Add(24 * time.Hour), IPAddresses: []net.IP{net.IPv4(127, 0, 0, 1)}}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, err
}

// usage reads the cgroup counters of the disposable node and its registry.
func usage(registryID string) (node, registry time.Duration, written int64) {
	field := func(path, name string) (total int64) {
		data, _ := os.ReadFile(path)
		for _, part := range strings.Fields(string(data)) {
			if value, found := strings.CutPrefix(part, name+"="); found {
				count, _ := strconv.ParseInt(value, 10, 64)
				total += count
			}
		}
		return total
	}
	cpu := func(path string) time.Duration {
		data, _ := os.ReadFile(path)
		_, rest, _ := strings.Cut(string(data), "usage_usec ")
		value, _, _ := strings.Cut(rest, "\n")
		count, _ := strconv.ParseInt(value, 10, 64)
		return time.Duration(count) * time.Microsecond
	}
	return cpu("/sys/fs/cgroup/cpu.stat"), cpu("/sys/fs/cgroup/docker/" + registryID + "/cpu.stat"), field("/sys/fs/cgroup/io.stat", "wbytes")
}

func command(name string, args ...string) error {
	_, err := output(name, args...)
	return err
}

func output(name string, args ...string) (string, error) {
	var stderr bytes.Buffer
	process := exec.Command(name, args...)
	process.Stderr = &stderr
	data, err := process.Output()
	if err != nil {
		return "", fmt.Errorf("%s %s: %w: %s", name, strings.Join(args, " "), err, strings.TrimSpace(stderr.String()))
	}
	return strings.TrimSpace(string(data)), nil
}
