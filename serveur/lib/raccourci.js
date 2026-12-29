/** Met une icône « Vitrine » sur le Bureau de Windows, seulement quand tu appuies sur le bouton des réglages. */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { ErreurSource } from './reseau.js';
import { RACINE } from './stockage.js';

export const possible = process.platform === 'win32';

// Les chemins passent par des variables : un dossier au nom compliqué ne peut pas casser la commande.
const COMMANDE = `
$ErrorActionPreference = 'Stop'
$bureau = $env:VITRINE_BUREAU
if (-not $bureau) { $bureau = [Environment]::GetFolderPath('Desktop') }
$lien = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $bureau 'Vitrine.lnk'))
$lien.TargetPath = $env:VITRINE_CIBLE
$lien.WorkingDirectory = $env:VITRINE_DOSSIER
$lien.IconLocation = $env:VITRINE_ICONE
$lien.Description = 'Ouvrir Vitrine'
$lien.Save()`;

export async function creer(dossier = RACINE) {
  const refus = message => new ErreurSource(message, { genre: 'refus' });
  if (!possible) throw refus('Cette fonction existe seulement sous Windows.');
  // Un dossier de travail provisoire peut disparaître : l'icône ne mènerait alors plus nulle part.
  if (/\\AppData\\/i.test(dossier)) throw refus("Range d'abord le dossier de Vitrine à un endroit à toi, par exemple dans Documents. Ensuite, rouvre Vitrine et recommence.");
  try {
    await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', COMMANDE], {
      windowsHide: true, timeout: 20_000,
      env: {
        ...process.env,
        VITRINE_CIBLE: path.join(dossier, 'Ouvrir Vitrine.cmd'), VITRINE_DOSSIER: dossier, VITRINE_ICONE: path.join(dossier, 'site', 'icones', 'icone.ico'),
      },
    });
  } catch (e) {
    console.error(e.stderr || e.message);
    throw new ErreurSource("Windows n'a pas laissé créer l'icône. Fais un clic droit sur « Ouvrir Vitrine », puis « Envoyer vers » et « Bureau (créer un raccourci) ».");
  }
  return { ok: true };
}
