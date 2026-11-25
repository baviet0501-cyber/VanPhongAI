import fs from "node:fs/promises";
import path from "node:path";

export async function runOnSiteSetupWizard(rootDir: string): Promise<{ mcpConfigPath: string }> {
  const mcpConfigPath = path.join(rootDir, ".mcp.json");
  const config = {
    mcpServers: {
      "vanphongai-brain": {
        command: "npx",
        args: ["tsx", "src/mcp/server.ts"],
        cwd: rootDir
      }
    }
  };

  await fs.writeFile(mcpConfigPath, JSON.stringify(config, null, 2) + "\n", "utf8");
  return { mcpConfigPath };
}
