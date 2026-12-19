# Cluster console (branch `k8s-console`)

A read-only Kubernetes console in the agent ops design, in the spirit of Lens.
This branch renders the console (`src/k8s`); the agent console's code is still
here and shares its 3D stage, cards and styles.

```
npm install
npm run dev
npm run build:single   # dist-single/index.html, the preview
```

One main screen, laid out like the agent console's home in the design:

- **City:** the design's 24 towers, one workload each. The biggest workload by
  memory takes the tallest tower, a failing one takes the red tower, one that
  isn't ready takes the lime one, the rest follow by memory. Cards on the
  failing and not-ready towers open the pod's logs.
- **Side panel:** workloads, pods, nodes and restarts with healthy and
  needs-a-look tiles (the workload tiles light their towers), cluster CPU for
  the last hour, the selected workload's memory with a time scrubber, a memory
  gauge with a node alert line, and live events.
- **Below:** node load (memory or CPU per node) and memory by namespace with the
  change over 30 minutes.

Pods open a drawer with logs (follow, filter, wrap, previous container),
containers, events and YAML; nodes open one with usage, requests and their pods.
The cluster picker is in the top bar. Scale, restart, delete, exec, cordon and
drain show as disabled: they come with a write version.

The data is three sample clusters (`src/k8s/mock.ts`), stepped every 2 s, with a
crash loop after a password rotation, a pod that can't be scheduled, a node under
memory pressure and a failed image pull on staging.

## Real cluster

Every screen reads through one interface, `ClusterSource` in `src/k8s/source.ts`:
`clusters()`, `watch(cluster, onSnapshot)` and `logs(cluster, pod, onLine)`. The
types in `src/k8s/types.ts` are trimmed views of the API objects. To go live,
replace `MockSource` with `ApiSource` in `src/k8s/useCluster.ts`; `ApiSource` is a
sketch of the client and is not tested against a backend yet.

The backend this assumes:

- A small service in the cluster (Go with client-go, or Node), running as its own
  ServiceAccount. It keeps shared informers on nodes, pods, deployments,
  statefulsets, daemonsets, cronjobs, jobs, services, ingresses, configmaps,
  secrets (metadata only), namespaces and events, plus metrics-server for usage.
- It pushes snapshots to the browser over server-sent events (`GET
  /api/clusters/{id}/watch`), throttled to one every second or two, and streams
  logs from `pods/log?follow=true` (`GET .../pods/{pod}/logs`).
- RBAC for read-only: a ClusterRole with `get`, `list`, `watch` on those
  resources and `get` on `pods/log`. Reading a Secret's key names means reading
  the Secret, so the backend strips the values before anything leaves it. A
  stricter option is a metadata-only informer for Secrets, which drops key names
  too.
- Auth in front: OIDC through the ingress (oauth2-proxy), and the backend
  impersonates the signed-in user (`Impersonate-User`, `Impersonate-Group`) so
  Kubernetes RBAC decides what each person sees.
- More than one cluster: either one backend per cluster behind a picker, or one
  backend with a kubeconfig per cluster in a Secret.
- Writes later: separate verbs (`patch` on scale, `delete` on pods,
  `create` on `pods/exec`), each behind a confirm and an audit log entry.

---

# Agent ops console

A working build of the Photoshop design: an operations console for AI agents
with a live 3D "agent city".

```
npm install
npm run dev            # local dev server
npm run build          # dist/
npm run build:single   # dist-single/index.html, everything inlined (used for the preview)
```

## What's in it

- **Agent city** (`src/city/scene.ts`): three.js, orthographic isometric camera, one tower per
  agent. Tower height is proportional to runs today, roofs glow while an agent is active, streets
  carry lit data lines with pulses running along them, bloom via `UnrealBloomPass`. Drag to pan,
  ctrl+wheel or pinch to zoom, two fingers on touch (one finger still scrolls the page).
  Labels are HTML, re-anchored to their towers every frame (`src/city/CityView.tsx`).
- **Panels** (`src/components`): stat strip (segments re-label the tiles), run success rate
  (stepped line, peak-hour bars, day average, hover tooltip), agent sparkline with an hour
  scrubber, budget gauge (+/- change the daily limit), live tasks with approve/decline,
  latency (p50/p95 toggle) and spend.
- **Data** (`src/data/model.ts`): one mock state object, stepped every 2 s. Everything on screen
  is derived from it, so the totals agree (spend columns add up to the total, the success
  headline is run-weighted, the city follows agent status). Pause with the "Live" chip.

To wire real data, replace `initialState()` / `step()` with your API and keep the `State` shape.

Layouts: the design layout from 1200 px up, a two-column layout below that, a single column
under 900 px. Respects `prefers-reduced-motion`.

## Run on Kubernetes

The app is static, so the image is just the built bundle behind an
unprivileged nginx: UID 101, port 8080, read-only root filesystem, all
capabilities dropped. It meets the `restricted` Pod Security Standard.

```
deploy/
  nginx/                nginx.conf, site config, security headers
  k8s/base/             Deployment, Service, Ingress, HPA, PDB, NetworkPolicy, ServiceAccount
  k8s/overlays/dev/     namespace agent-ops-dev, 1 replica, host agent-ops.dev.local
  k8s/overlays/prod/    namespace agent-ops, 3 to 10 replicas, TLS via cert-manager
```

Build and push the image (set the tag in the overlay's `images:` to match):

```bash
docker build --build-arg VERSION=0.1.0 -t ghcr.io/hazoma12/agent-ops-dashboard:0.1.0 .
docker push ghcr.io/hazoma12/agent-ops-dashboard:0.1.0
```

Deploy:

```bash
kubectl apply -k deploy/k8s/overlays/dev
kubectl -n agent-ops-dev rollout status deploy/agent-ops-dashboard
kubectl -n agent-ops-dev port-forward svc/agent-ops-dashboard 8080:80   # then open http://localhost:8080
```

Before prod, set the host and the cert-manager issuer in
`deploy/k8s/overlays/prod/kustomization.yaml`. The NetworkPolicy lets in
traffic only from the `ingress-nginx` namespace and allows no egress; if
your ingress controller lives elsewhere, change the namespace in
`deploy/k8s/base/networkpolicy.yaml`. `kubectl port-forward` goes through
the API server, so it keeps working under the policy.

What each pod gets:

| | |
|---|---|
| Probes | readiness and liveness on `GET /healthz`, answered by nginx itself |
| Resources | 20m CPU and 48Mi memory requested, 48Mi memory limit, no CPU limit |
| Rollouts | `maxUnavailable: 0`, `maxSurge: 1`, 5s preStop so the endpoint drains first |
| Spread | across nodes and zones when the cluster has them |
| Caching | hashed `/assets/` cached for a year, `index.html` revalidated on every load |
| Headers | CSP, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policy |
