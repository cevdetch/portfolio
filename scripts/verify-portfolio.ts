import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { verifyPortfolio } from '../src/gates/portfolio.ts';
import { denylistStatus, parseDenylist } from '../src/gates/privacy.ts';
import { readBuildReceipt } from '../src/integrations/receipt.ts';

async function denylist(): Promise<string[]> {
  const raw =
    process.env['PRIVACY_DENYLIST'] ??
    (await readFile('.privacy-denylist', 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    }));
  return parseDenylist(raw);
}

if (import.meta.main) {
  try {
    const root = pathToFileURL(`${process.cwd()}/`);
    const terms = await denylist();
    const status = denylistStatus(terms.length, Boolean(process.env['CI']));
    if (status.warning) console.warn(status.warning);
    const { errors, scanned } = await verifyPortfolio(root, await readBuildReceipt(root), terms);
    if (status.error) errors.unshift(status.error);
    if (errors.length > 0) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else
      console.log(
        `Portfolio output verified: ${scanned.pages} pages, ${scanned.files} files scanned, ${terms.length} deny-list terms` +
          (terms.length
            ? `, also checked against ${scanned.tracked} tracked files and ${scanned.commits} commit messages.`
            : '.'),
      );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
