import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Route } from '@playwright/test';

const cacheDir = path.join(__dirname, '..', 'node_modules', '.cache', 'app-static');

/**
 * Serves the app's scripts, styles and fonts from disk, downloading each one only once. Their names
 * contain a hash of their content, so a new release uses new names and a cached copy is never stale.
 */
export async function serveStaticFile(route: Route): Promise<void> {
  const cached = path.join(cacheDir, encodeURIComponent(new URL(route.request().url()).pathname));
  try {
    // Playwright works out the content type from the file extension.
    if (existsSync(cached)) return await route.fulfill({ path: cached });

    const response = await route.fetch();
    if (response.ok()) {
      // Write then rename, so that another worker never reads half a file.
      const partial = `${cached}.${process.pid}.${Date.now()}`;
      await mkdir(cacheDir, { recursive: true });
      await writeFile(partial, await response.body());
      await rename(partial, cached).catch(() => undefined);
    }
    await route.fulfill({ response });
  } catch {
    // The page closed or the download failed. Aborting lets the browser report a missing file.
    await route.abort().catch(() => undefined);
  }
}
