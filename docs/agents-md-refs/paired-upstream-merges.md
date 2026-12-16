# Upstream merge experiment closed

On December 16, 2026, the conflict-reduction experiment was declared unsuccessful. Its goal was to reduce manual repairs during upstream updates. In the [failed scheduled merge](https://github.com/andremohrmann/orca/actions/runs/49671253277), production had seven raw conflicts and the experiment had six. Four on each branch required manual resolution. In the [final paired build](https://github.com/andremohrmann/orca/actions/runs/49791881818), both branches built successfully after automatically resolving one workflow conflict each.

The experiment ended at [53f4807d5e81](https://github.com/andremohrmann/orca/commit/53f4807d5e816cc4608aaa0d32875685a4322d75). Its history is preserved under the tag `archive/orca-conflict-reduction-2026-12-16`.

The Custom Windows update workflow builds `custom/orca-dashboard-live-view` on push. The scheduled job at 03:17 UTC and manual runs merge upstream before building. A manual run can pin an upstream commit. A successful build publishes the Windows installer and update feed. Each run saves its production merge report as a workflow artifact.
