# Why image pulls are slow

Diagnosis of pulls from a local OCI registry, without changing their behavior.

## Summary

- **On a fast local network, almost all the time is unpacking.** Of the 2.1 s that
  a 326 MB image takes, about 1.9 s have a layer being extracted. Docker extracts
  layers one after another, so more layers do not help.
- **Many small files make it worse.** The same size with 20,000 files takes 5.8 s,
  2.8 times as long.
- **At 1 Gbit/s or less, the network takes over.** At 100 Mbit/s, the download is
  26.2 of 26.5 s.
- **JobDock adds nothing measurable.** Its pulls take the same as `docker pull`,
  within the variation between runs.
- **Registry, TLS and authentication are not the problem.** Resolving the image takes
  10 to 20 ms, TLS makes no clear difference, and the registry uses 0.1 to 0.3 s of CPU.
- **A repeated pull takes about 20 ms**, because every layer is already there.

## Measurements

Eight cold and eight warm pulls per method and scenario, on an otherwise idle
machine: Docker 28.5.2 with overlay2, 12 CPUs, registry on the same host. Times are
p50 / p95 in milliseconds. Download and extraction overlap, so they do not add up.

| Scenario | Size | `docker pull` | JobDock | Resolve | Download | Extract | After last byte | Warm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Small | 11 MB | 225 / 245 | 195 / 241 | 14 / 27 | 9 / 10 | 126 / 164 | 168 / 204 | 25 / 29 |
| One layer | 326 MB | 2317 / 2551 | 2293 / 2747 | 12 / 21 | 425 / 511 | 1875 / 2201 | 1896 / 2218 | 17 / 28 |
| 12 layers | 326 MB | 2259 / 2758 | 2085 / 3013 | 11 / 20 | 124 / 588 | 1925 / 2367 | 1948 / 2855 | 18 / 30 |
| 20,000 files | 327 MB | 5732 / 6691 | 5849 / 6923 | 10 / 14 | 176 / 1808 | 5638 / 6751 | 5655 / 6712 | 16 / 39 |
| 12 layers, TLS | 326 MB | 2226 / 2716 | 2157 / 2920 | 12 / 13 | 170 / 799 | 2006 / 2498 | 1972 / 2746 | 16 / 26 |
| 12 layers, 1 Gbit/s | 326 MB | 4331 / 4568 | 4425 / 4559 | 12 / 19 | 4101 / 4353 | 1971 / 2121 | 288 / 381 | 16 / 26 |
| 12 layers, 100 Mbit/s | 326 MB | 26516 / 27271 | 26472 / 27435 | 20 / 96 | 26153 / 26219 | 1981 / 5177 | 242 / 1035 | 24 / 84 |
| Two images at once | 654 MB | 5567 / 15561 | 5438 / 14595 | 10 / 65 | 165 / 1535 | 1709 / 5349 | 1701 / 5230 | 15 / 86 |

Phases and the warm column are from the JobDock pulls. The two images are the ones
with 12 layers and with 20,000 files.

| Scenario | Throughput | Node CPU | Registry CPU | Written to disk |
| --- | ---: | ---: | ---: | ---: |
| One layer | 142 MB/s | 5.9 s | 0.1 s | 629 MB |
| 12 layers | 157 MB/s | 5.8 s | 0.2 s | 630 MB |
| 20,000 files | 56 MB/s | 11.5 s | 0.2 s | 667 MB |
| 12 layers, 1 Gbit/s | 74 MB/s | 7.2 s | 0.2 s | 630 MB |
| 12 layers, 100 Mbit/s | 12 MB/s | 9.2 s | 0.2 s | 630 MB |
| Two images at once | 120 MB/s | 16.0 s | 0.3 s | 1297 MB |

Docker writes about twice the download, because it stores the compressed layer
before unpacking it.

Each stage was also run alone, one layer at a time (p50, ms):

| Image | Read blobs | SHA-256 | gunzip, one thread | unpigz | Write files |
| --- | ---: | ---: | ---: | ---: | ---: |
| One layer | 141 | 960 | 2294 | 1481 | 164 |
| 12 layers | 140 | 978 | 2329 | 1483 | 195 |
| 20,000 files | 126 | 968 | 2352 | 1486 | 506 |

Decompression is the most expensive stage by itself. Docker reports verification
and extraction together with other work, so these figures explain the total but
cannot be subtracted from it. In particular, writing 20,000 files alone takes only
0.3 s more, while the whole pull takes 3.8 s more: the rest appears inside Docker's
storage driver, and this benchmark does not split it further.

## What JobDock does around the pull

- There is one `POST /images/create` call and no retry in the agent; Docker retries
  layer downloads itself. A failed pull fails the attempt.
- JobDock sets no time limit on the pull. A stalled registry keeps the job in
  `PULLING_IMAGE` until it is stopped or Docker gives up. Reaching the Docker socket
  has a 10 s limit.
- Input files are prepared before the pull starts, not at the same time. A job with
  large inputs waits for both.
- After the pull there is one local request to read the digest.

## Seeing it in a real installation

The agent logs every registry pull as `image_pulled`, with cache result (`hit`,
`partial` or `miss`), layers, bytes and the milliseconds of each phase. The same data
is attached to the job's `image_pull_finished` event.

- `extract_ms` close to `total_ms`: the node's CPU or disk is the limit.
- `download_ms` close to `total_ms` and a low `unpack_tail_ms`: the network or the
  registry is the limit.
- `cache` is `miss` for an image that ran there recently: something removes images
  from the node.

## What would help

Not applied, in the order suggested by the data:

1. Keep images on the nodes. It turns seconds into about 20 ms.
2. Build images with fewer small files, for example without package caches.
3. Compress layers with zstd, which decompresses faster than gzip. Images built by
   JobDock already use it.
4. Prepare inputs during the pull, which matters for jobs with large inputs.

A faster registry or turning TLS off would not be noticeable.

## Reproducing it

```sh
go run ./tests/pullbench -runs 8                       # everything, about 25 minutes
go run ./tests/pullbench -runs 2 -only "20k files"     # some scenarios
go run ./tests/pullbench -containerd-store             # containerd image store
```

It needs Docker with permission to run privileged containers. It starts its own
daemon and registry in a container called `jobdock-pullbench`, never touches the
images of the host, and removes the container when it finishes. Leave the machine
idle: with other work running, p95 doubled.

The results depend on the hardware. The registry is on the same machine and slower
networks are simulated by limiting its bandwidth, without added latency. The host
runs Docker Desktop on Windows, so a Linux node with a different disk will give
other absolute times.
