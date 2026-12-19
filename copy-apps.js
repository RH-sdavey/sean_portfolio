// Puts the built project apps inside this site, so one push publishes everything.
// Build each app first (npm run build in its own folder), then run: npm run apps
import { cpSync, existsSync, rmSync } from 'node:fs';

const APPS = { 'azure-automation-tool': '../projects/azure_automation_tool_2/dist', nim: '../projects/nim/dist' };
for (const [folder, from] of Object.entries(APPS)) {
  if (!existsSync(`${from}/index.html`)) throw new Error(`${from} has no build yet. Run npm run build there first.`);
  rmSync(folder, { recursive: true, force: true });
  cpSync(from, folder, { recursive: true });
  console.log(`${folder} copied`);
}
