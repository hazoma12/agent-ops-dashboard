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
