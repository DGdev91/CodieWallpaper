// Coding agents (beta): a task dictated to the Pod goes to Claude Code or Codex,
// in an allowed folder, after confirmation on the PC. The result is announced by
// the Pod (POST /agent/results, 200 characters at most).
import { spawn } from 'node:child_process';
import { t } from '../shared/i18n.mjs';

const SUMMARY = '\n\nQuand tu as fini, termine par une ligne qui commence par « RÉSUMÉ : » (200 caractères au plus, en français parlé), pour l’annoncer à voix haute.';

export function runAgent({ kind = 'claude', task, folder, timeoutMs = 30 * 60000, log = () => {} }) {
  return new Promise(resolve => {
    // The text goes through standard input: no quoting problems.
    const [cmd, args] = kind === 'codex' ? ['codex', ['exec', '-']] : ['claude', ['-p', '--output-format', 'text']];
    const ch = spawn(cmd, args, { cwd: folder, shell: true, windowsHide: true, env: process.env });
    let out = '', err = '';
    const timer = setTimeout(() => { try { ch.kill(); } catch { /* finished */ } }, timeoutMs);
    ch.stdout.on('data', d => { out += d; if (out.length > 200000) out = out.slice(-100000); });
    ch.stderr.on('data', d => { err += d; if (err.length > 20000) err = err.slice(-10000); });
    ch.on('error', e => { clearTimeout(timer); resolve({ ok: false, summary: t('L’agent n’a pas pu démarrer : {error}', { error: e.message }).slice(0, 200) }); });
    ch.on('close', code => {
      clearTimeout(timer);
      const m = /R[ÉE]SUM[ÉE]\s*:\s*(.+)\s*$/im.exec(out);
      const summary = (m?.[1] ?? out.trim().split('\n').filter(Boolean).pop() ?? '').trim();
      log(`agent ${kind} terminé (code ${code})`);
      resolve({ ok: code === 0, summary: (code === 0 ? summary || t('Tâche terminée.') : t('L’agent a échoué : {error}', { error: summary || err.trim().split('\n').pop() || code })).slice(0, 200), output: out });
    });
    ch.stdin.end(`${task}${SUMMARY}`);
  });
}
