import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './CryptoLab.css';
import * as C from '../crypto/core';
import { ALGORITHMS, CATEGORY, STATUS, type Algorithm } from '../crypto/catalog';
import { ROUTES, symbolsFor } from '../crypto/diagram';
import { publicParams, buildTrace, exportableTrace, type Trace } from '../crypto/session';
import { MAX_FILE_BYTES } from '../crypto/container';
import type { Job } from '../crypto/crypto.worker';

type Op = Algorithm['ops'][number];
interface Props { lang: 'ar' | 'en'; onClose: () => void; onInsertText?: (text: string) => void }

const HASH_NAME: Record<string, C.HashName> = { md5: 'MD5', sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512', sha3_256: 'SHA3-256', sha3_512: 'SHA3-512', blake3: 'BLAKE3' };

/** One worker per job, so Cancel can simply terminate it. */
function startJob<T>(job: Job, onProgress?: (p: number) => void) {
  const worker = new Worker(new URL('../crypto/crypto.worker.ts', import.meta.url), { type: 'module' });
  let reject: (e: Error) => void = () => {};
  const promise = new Promise<{ result: T; ms: number }>((resolve, rej) => {
    reject = rej;
    worker.onmessage = (e) => {
      if (e.data.type === 'progress') { onProgress?.(e.data.total ? e.data.done / e.data.total : 1); return; }
      worker.terminate();
      if (e.data.type === 'done') resolve(e.data); else rej(new Error(e.data.message));
    };
    worker.onerror = (e) => { worker.terminate(); rej(new Error(e.message || 'Worker error')); };
    worker.postMessage(job);
  });
  return { promise, cancel: () => { worker.terminate(); reject(new Error('cancelled')); } };
}

function download(data: Blob | string, name: string) {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const Flow: React.FC<{ alg: Algorithm; current: number; done: Set<string>; title: (i: number) => string; onPick: (i: number) => void }> = ({ alg, current, done, title, onPick }) => {
  const route = ROUTES[alg.id] ?? {};
  const at = (id: string) => alg.stages.findIndex((s) => s.id === id);
  const y = (i: number) => i * 52 + 24;
  const targets = (route.key?.to ?? []).map(at).filter((i) => i >= 0);
  return (
    <svg viewBox={`0 0 340 ${alg.stages.length * 52 + 8}`} style={{ maxWidth: 400, margin: 'auto' }} role="group" aria-label={alg.name}>
      {route.key && targets.length > 0 && <g>
        <text x="20" y="14" textAnchor="middle">{route.key.label}</text>
        <line x1="20" y1="20" x2="20" y2={y(Math.max(...targets))} strokeDasharray="4 3" />
        {targets.map((i) => <line key={i} x1="20" y1={y(i)} x2="60" y2={y(i)} strokeDasharray="4 3" />)}
      </g>}
      {route.loops?.map((l) => {
        const a = at(l.from), b = at(l.to);
        if (a < 0 || b < 0) return null;
        return <g key={l.from}>
          <path d={`M270 ${y(b) + 8} H300 V${y(a) - 8} H270 m8 -5 l-8 5 l8 5`} fill="none" stroke="currentColor" />
          <text x="304" y={(y(a) + y(b)) / 2 + 4}>{l.label}</text>
        </g>;
      })}
      {alg.stages.map((s, i) => (
        <React.Fragment key={s.id}>
          {i > 0 && <line x1="165" y1={i * 52 - 12} x2="165" y2={i * 52 + 8} />}
          <g className={i === current ? 'now' : done.has(s.id) ? 'done' : ''} tabIndex={0} role="button" aria-current={i === current}
            onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); } }}>
            <rect x="60" y={i * 52 + 8} width="210" height="32" rx="8" />
            <text x="165" y={i * 52 + 28} textAnchor="middle">{i + 1}. {title(i)}</text>
          </g>
        </React.Fragment>
      ))}
      <circle cx="44" cy={y(current)} r="6" />
    </svg>
  );
};

export const CryptoLab: React.FC<Props> = ({ lang, onClose, onInsertText }) => {
  const T = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [tab, setTab] = useState<'text' | 'file'>('text');
  const [id, setId] = useState('aes');
  const alg = ALGORITHMS.find((a) => a.id === id)!;
  const [op, setOp] = useState<Op>('encrypt');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [shift, setShift] = useState(3);
  const [alphabet, setAlphabet] = useState(C.LATIN);
  const [cost, setCost] = useState(10);
  const [expected, setExpected] = useState('');
  const [keys, setKeys] = useState({ publicKey: '', privateKey: '' });
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [step, setStep] = useState(0);
  const [params, setParams] = useState<{ made: boolean; list: [string, string][] }>({ made: false, list: [] });
  const [stage, setStage] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(3);
  const [reveal, setReveal] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileOp, setFileOp] = useState<'encrypt' | 'decrypt'>('encrypt');
  const [fileMode, setFileMode] = useState<'password' | 'rsa'>('password');
  const [fileResult, setFileResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [fileHash, setFileHash] = useState('');
  const cancel = useRef<() => void>(() => {});

  const clearResult = () => { setOutput(''); setTrace(null); setStep(0); setStage(0); setPlaying(false); setError(''); setStatus(''); setReveal(false); setFileResult(null); setFileHash(''); };
  const choose = (next: string) => {
    const a = ALGORITHMS.find((x) => x.id === next)!;
    cancel.current(); setId(next); setOp(a.ops[0]); setPassword(''); clearResult();
  };
  useEffect(() => () => cancel.current(), []);

  const showStep = (i: number, t = trace) => {
    if (!t) return;
    const n = Math.max(0, Math.min(t.steps.length - 1, i));
    setStep(n);
    const at = alg.stages.findIndex((s) => s.id === t.steps[n].stage);
    if (at >= 0) setStage(at);
  };
  useEffect(() => {
    if (!playing || !trace) return;
    if (step >= trace.steps.length - 1) { setPlaying(false); return; }
    const timer = setTimeout(() => showStep(step + 1), 1200 / speed);
    return () => clearTimeout(timer);
  }, [playing, step, speed, trace]);

  const pickStage = (i: number) => {
    setPlaying(false); setStage(i);
    if (!trace) return;
    const n = trace.steps.findIndex((s) => s.stage === alg.stages[i].id);
    if (n >= 0) setStep(n);
  };

  async function job<R>(j: Job) {
    const run = startJob<R>(j, setProgress);
    cancel.current = run.cancel;
    return run.promise;
  }
  async function guard(work: () => Promise<void>) {
    cancel.current(); setError(''); setStatus(T('جارٍ التنفيذ…', 'Working…')); setBusy(true); setProgress(0);
    try { await work(); }
    catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(m === 'cancelled' ? '' : m); setStatus(m === 'cancelled' ? T('أُلغيت العملية.', 'Cancelled.') : '');
    } finally { setBusy(false); }
  }

  const runText = () => guard(async () => {
    setOutput(''); setTrace(null); setReveal(false); setPlaying(false);
    const decrypt = op === 'decrypt' || op === 'decode';
    const text = async (fn: Extract<Job, { kind: 'text' }>['fn'], ...args: unknown[]) => (await job<string>({ kind: 'text', fn, args })).result;
    const t0 = performance.now();
    let out = '';
    let key: Uint8Array | undefined;
    if (id === 'aes') {
      out = await text(decrypt ? 'aesDecryptText' : 'aesEncryptText', input, password);
      const salt = C.fromB64(decrypt ? input : out).slice(4, 20);
      key = (await job<Uint8Array>({ kind: 'text', fn: 'deriveKey', args: [password, salt] })).result;
    } else if (id === 'des') out = await text(decrypt ? 'desDecryptText' : 'desEncryptText', input, password);
    else if (id === 'rsa') out = await text(decrypt ? 'rsaDecryptText' : 'rsaEncryptText', input, decrypt ? keys.privateKey : keys.publicKey);
    else if (id === 'caesar') out = C.caesar(input, shift, decrypt, alphabet);
    else if (id === 'base64') out = decrypt ? C.fromUtf8(C.fromB64(input)) : C.toB64(C.utf8(input));
    else if (id === 'bcrypt') {
      if (op === 'verify') out = (await job<boolean>({ kind: 'text', fn: 'bcryptVerify', args: [password, expected.trim()] })).result ? T('✔ كلمة المرور مطابقة', '✔ Password matches') : T('✘ غير مطابقة', '✘ Does not match');
      else out = await text('bcryptHash', password, cost);
    } else {
      const digest = C.hashHex(HASH_NAME[id], C.utf8(input));
      out = op === 'verify' ? `${digest}\n${digest === expected.trim().toLowerCase() ? T('✔ مطابقة', '✔ Match') : T('✘ غير مطابقة', '✘ Mismatch')}` : digest;
    }
    const ms = performance.now() - t0;
    setOutput(out);
    setParams({ made: !decrypt, list: publicParams({ algorithm: id, decrypt, input: id === 'bcrypt' ? '' : input, output: id === 'bcrypt' && op === 'verify' ? expected.trim() : out.split('\n')[0], password, shift, alphabet, key }) });
    const t = buildTrace({ algorithm: id, decrypt, input: id === 'bcrypt' ? '' : input, output: id === 'bcrypt' && op === 'verify' ? expected.trim() : out.split('\n')[0], password, shift, alphabet, key }, alg.stages.map((s) => s.id));
    key?.fill(0);
    setTrace(t); showStep(0, t); setPlaying(true);
    setStatus(T(`تم خلال ${ms.toFixed(0)} ملّي ثانية`, `Done in ${ms.toFixed(0)} ms`));
  });

  const makeKeys = () => guard(async () => {
    const r = await job<{ publicKey: string; privateKey: string }>({ kind: 'rsaKeys', bits: 2048 });
    setKeys(r.result); setStatus(T('وُلِّد زوج مفاتيح 2048 بت. احفظ المفتاح الخاص؛ لا يُخزَّن في التطبيق.', 'Generated a 2048-bit key pair. Save the private key; the app does not store it.'));
  });

  const runFile = () => guard(async () => {
    if (!file) throw new Error(T('اختر ملفاً.', 'Choose a file.'));
    setFileResult(null); setFileHash('');
    if (!alg.reversible) {
      const r = await job<string>({ kind: 'hashFile', file, hash: HASH_NAME[id] });
      setFileHash(r.result); setStatus(T(`تم خلال ${r.ms.toFixed(0)} ملّي ثانية`, `Done in ${r.ms.toFixed(0)} ms`));
      return;
    }
    const secret = fileMode === 'rsa' ? (fileOp === 'encrypt' ? { publicKey: keys.publicKey } : { privateKey: keys.privateKey }) : { password };
    if (fileOp === 'encrypt' && fileMode === 'password' && password.length < 8) throw new Error(T('استخدم كلمة مرور من 8 أحرف على الأقل.', 'Use a password of at least 8 characters.'));
    const r = await job<{ blob: Blob; name: string }>({ kind: fileOp === 'encrypt' ? 'encryptFile' : 'decryptFile', file, secret });
    setFileResult(r.result);
    const rate = file.size / 1048576 / (r.ms / 1000);
    setStatus(T(`تم: ${r.ms.toFixed(0)} ملّي ثانية — معدل مقاس ${rate.toFixed(1)} MB/s (يشمل اشتقاق المفتاح)`, `Done: ${r.ms.toFixed(0)} ms — measured ${rate.toFixed(1)} MB/s (includes key derivation)`));
  });

  const algorithms = tab === 'file' ? ALGORITHMS.filter((a) => a.id === 'aes' || HASH_NAME[a.id]) : ALGORITHMS;
  const switchTab = (next: 'text' | 'file') => { if (next === 'file' && !(id === 'aes' || HASH_NAME[id])) choose('aes'); else clearResult(); setTab(next); };
  const needsPassword = tab === 'text' ? id === 'aes' || id === 'des' || id === 'bcrypt' : id === 'aes' && fileMode === 'password';
  const needsKeys = tab === 'text' ? id === 'rsa' : id === 'aes' && fileMode === 'rsa';
  const current = alg.stages[stage];
  const shown = trace?.steps[step]?.stage === current.id ? trace.steps[step] : undefined;
  const done = useMemo(() => new Set(trace?.steps.slice(0, step).map((s) => s.stage) ?? []), [trace, step]);
  const usePublic = tab === 'file' ? fileOp === 'encrypt' : op === 'encrypt';
  const opLabel: Record<Op, string> = { encrypt: T('تشفير', 'Encrypt'), decrypt: T('فك التشفير', 'Decrypt'), hash: T('تجزئة', 'Hash'), verify: T('تحقق', 'Verify'), encode: T('ترميز', 'Encode'), decode: T('فك الترميز', 'Decode') };

  return createPortal(
    <div className="cl" dir={lang === 'ar' ? 'rtl' : 'ltr'} onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <h2>🔐 {T('مختبر التشفير', 'Cryptography Lab')}</h2>
        <button className={tab === 'text' ? 'on' : ''} onClick={() => switchTab('text')}>{T('النصوص', 'Text')}</button>
        <button className={tab === 'file' ? 'on' : ''} onClick={() => switchTab('file')}>{T('الملفات', 'Files')}</button>
        <button onClick={onClose}>✕ {T('إغلاق', 'Close')}</button>
      </header>
      <div className="body">
        <div className="side">
          <label>{T('الخوارزمية', 'Algorithm')}
            <select value={id} onChange={(e) => choose(e.target.value)}>
              {algorithms.map((a) => <option key={a.id} value={a.id}>{a.name} — {CATEGORY[a.category][lang]}</option>)}
            </select>
          </label>
          <div className="row"><span className={`badge ${alg.status}`}>{STATUS[alg.status][lang]}</span><span className="badge">{alg.reversible ? T('قابل للعكس', 'Reversible') : T('أحادي الاتجاه', 'One-way')}</span></div>
          <div>{alg.purpose[lang]}</div>
          <div style={{ color: '#9eacbd', fontSize: 12 }}>{alg.needs[lang]}</div>
          {alg.warning && <div className="warn">{alg.warning[lang]}</div>}

          {tab === 'text' && <>
            <div className="row">{alg.ops.map((o) => <button key={o} className={o === op ? 'on' : ''} onClick={() => { setOp(o); clearResult(); }}>{opLabel[o]}</button>)}</div>
            {id !== 'bcrypt' && <label>{T('المدخل', 'Input')}<textarea value={input} onChange={(e) => setInput(e.target.value)} /></label>}
          </>}
          {tab === 'file' && <>
            {alg.reversible && <>
              <div className="row">{(['encrypt', 'decrypt'] as const).map((o) => <button key={o} className={o === fileOp ? 'on' : ''} onClick={() => { setFileOp(o); setFile(null); clearResult(); }}>{opLabel[o]}</button>)}</div>
              <label>{T('حماية المفتاح', 'Key protection')}
                <select value={fileMode} onChange={(e) => { setFileMode(e.target.value as 'password' | 'rsa'); clearResult(); }}>
                  <option value="password">{T('كلمة مرور (Argon2id)', 'Password (Argon2id)')}</option>
                  <option value="rsa">{T('هجين: RSA-OAEP + AES', 'Hybrid: RSA-OAEP + AES')}</option>
                </select>
              </label>
            </>}
            <label>{T('الملف', 'File')} (≤ {MAX_FILE_BYTES / 1048576} MB)
              <input key={fileOp + String(alg.reversible)} type="file" accept={alg.reversible && fileOp === 'decrypt' ? '.msef' : undefined} onChange={(e) => { setFile(e.target.files?.[0] ?? null); clearResult(); }} />
            </label>
            {file && <div className="mono">{file.name} · {file.size.toLocaleString('en')} bytes · {alg.name} · {alg.reversible ? opLabel[fileOp] : opLabel.hash}</div>}
          </>}

          {needsPassword && <label>{id === 'des' ? T('المفتاح (8 بايت)', 'Key (8 bytes)') : T('كلمة المرور', 'Password')}
            <span className="row"><input style={{ flex: 1, width: 'auto' }} type={show ? 'text' : 'password'} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" onClick={() => setShow(!show)}>{show ? '🙈' : '👁'}</button></span>
          </label>}
          {needsKeys && <>
            <button onClick={makeKeys} disabled={busy}>{T('توليد زوج مفاتيح 2048', 'Generate 2048-bit key pair')}</button>
            <label>{usePublic ? T('المفتاح العام', 'Public key') : T('المفتاح الخاص (سري)', 'Private key (secret)')}
              {usePublic
                ? <textarea value={keys.publicKey} onChange={(e) => setKeys({ ...keys, publicKey: e.target.value })} />
                : <input type={show ? 'text' : 'password'} autoComplete="off" value={keys.privateKey} onChange={(e) => setKeys({ ...keys, privateKey: e.target.value.trim() })} />}
            </label>
            <div className="row">
              <button disabled={!keys.publicKey} onClick={() => download(keys.publicKey, 'public-key.txt')}>{T('حفظ العام', 'Save public')}</button>
              <button disabled={!keys.privateKey} onClick={() => download(keys.privateKey, 'private-key.txt')}>{T('حفظ الخاص', 'Save private')}</button>
            </div>
          </>}
          {tab === 'text' && id === 'caesar' && <>
            <label>{T('الإزاحة', 'Shift')}<input type="number" value={shift} onChange={(e) => setShift(Math.trunc(+e.target.value))} /></label>
            <label>{T('الأبجدية', 'Alphabet')}<input className="mono" value={alphabet} onChange={(e) => setAlphabet(e.target.value)} /></label>
          </>}
          {tab === 'text' && id === 'bcrypt' && op === 'hash' && <label>{T('الكلفة', 'Cost')} (4–15)<input type="number" min={4} max={15} value={cost} onChange={(e) => setCost(+e.target.value)} /></label>}
          {tab === 'text' && op === 'verify' && <label>{T('القيمة المتوقعة', 'Expected hash')}<input className="mono" value={expected} onChange={(e) => setExpected(e.target.value)} /></label>}

          <div className="row">
            <button className="pri" disabled={busy} onClick={tab === 'text' ? runText : runFile}>▶ {T('ابدأ', 'Start')}</button>
            {busy && <button onClick={() => cancel.current()}>{T('إلغاء', 'Cancel')}</button>}
          </div>
          {busy && <progress max={1} value={tab === 'file' && progress ? progress : undefined} />}
          {status && <div role="status">{status}</div>}
          {error && <div className="err" role="alert">{error}</div>}

          {tab === 'text' && output && <>
            <label>{T('الناتج', 'Output')}<textarea readOnly value={output} /></label>
            {trace && output && params.list.length > 0 && <div>
              <b>{params.made ? T('معاملات مولّدة (غير سرية)', 'Generated parameters (not secret)') : T('معاملات مقروءة من المدخل', 'Parameters read from input')}</b>
              <table dir="ltr"><tbody>{params.list.map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td className="mono">{v}</td></tr>)}</tbody></table>
            </div>}
            <div className="row">
              <button onClick={() => navigator.clipboard?.writeText(output).then(() => setStatus(T('نُسخ.', 'Copied.')), () => setError(T('تعذّر النسخ.', 'Copy failed.')))}>{T('نسخ', 'Copy')}</button>
              <button onClick={() => download(output, `${id}-${op}.txt`)}>{T('تنزيل', 'Download')}</button>
              {alg.reversible && <button onClick={() => { setInput(output); setOp(alg.ops[alg.ops.indexOf(op) ^ 1]); clearResult(); }}>⇄ {T('اعكس العملية', 'Reverse')}</button>}
            </div>
          </>}
          {tab === 'file' && fileResult && <button className="pri" onClick={() => download(fileResult.blob, fileResult.name)}>⬇ {fileResult.name}</button>}
          {tab === 'file' && fileHash && file && <>
            <div className="mono eq">{fileHash}</div>
            <button onClick={() => download(`algorithm: ${alg.name}\nfile: ${file.name}\nbytes: ${file.size}\ndigest: ${fileHash}\n`, `${file.name}.${id}.txt`)}>{T('تصدير تقرير', 'Export report')}</button>
            <label>{T('قارن ببصمة', 'Compare with digest')}<input className="mono" value={expected} onChange={(e) => setExpected(e.target.value)} /></label>
            {expected && <div>{expected.trim().toLowerCase() === fileHash ? T('✔ مطابقة', '✔ Match') : T('✘ غير مطابقة', '✘ Mismatch')}</div>}
          </>}

          <details>
            <summary>{T('الاستخدام في لغة MS', 'Use from the MS language')}</summary>
            <pre className="mono eq">{alg.ms}</pre>
            {onInsertText && <button onClick={() => { onInsertText(alg.ms + '\n'); onClose(); }}>{T('إدراج في المحرر', 'Insert into editor')}</button>}
          </details>
        </div>

        <div className="main">
          <div className="row" style={{ marginBottom: 8 }}>
            <button disabled={!trace} onClick={() => { if (trace && step >= trace.steps.length - 1) showStep(0); setPlaying(!playing); }}>{playing ? `⏸ ${T('إيقاف مؤقت', 'Pause')}` : `▶ ${T('تشغيل', 'Play')}`}</button>
            <button disabled={!trace} onClick={() => { setPlaying(false); showStep(step - 1); }}>{T('السابق', 'Back')}</button>
            <button disabled={!trace} onClick={() => { setPlaying(false); showStep(step + 1); }}>{T('خطوة', 'Step')}</button>
            <button disabled={!trace} onClick={() => { setPlaying(false); showStep(0); }}>{T('إعادة', 'Reset')}</button>
            <label className="row">{T('سرعة العرض', 'Playback speed')}<input type="range" min={1} max={20} value={speed} dir="ltr" onChange={(e) => setSpeed(+e.target.value)} /></label>
            {trace && <span className="mono">{step + 1}/{trace.steps.length}</span>}
            {trace && <button onClick={() => download(exportableTrace(alg.name, trace), `${id}-trace.json`)}>{T('تصدير الأثر', 'Export trace')}</button>}
          </div>
          <div className="warn" style={{ marginBottom: 8 }}>
            {!trace ? T('مخطط المراحل. اضغط «ابدأ» لتتبع مدخلك.', 'Stage diagram. Press Start to trace your input.')
              : trace.real ? T('أثر تعليمي: أُعيد حساب القيم وفق المعيار (AES وDES: الكتلة الأولى، SHA-256 وMD5: حتى 16 كتلة). التنفيذ الفعلي تقوم به المكتبة ولا تكشف حالاتها الداخلية.', 'Educational trace: values are recomputed from the standard (AES and DES: first block; SHA-256 and MD5: up to 16 blocks). The library does the real work and does not expose its internals.')
                : T('أثر مفاهيمي: المراحل والمعادلات عامة، دون قيم داخلية.', 'Conceptual trace: general stages and equations, without internal values.')}
            {' '}{T('شريط السرعة يخص العرض فقط.', 'The speed slider affects playback only.')}
          </div>
          <div className="panes">
            <section className="pane">
              <h3>{T('المخطط', 'Figure')}</h3>
              <Flow alg={alg} current={stage} done={done} title={(i) => alg.stages[i].title[lang]} onPick={pickStage} />
            </section>
            <section className="pane" aria-live="polite">
              <h3>{T('المعادلة', 'Equation')}</h3>
              <div>{T('المرحلة', 'Stage')} {stage + 1}/{alg.stages.length}: <b>{current.title[lang]}</b></div>
              <pre className="mono eq">{current.eq}</pre>
              <p>{current.text[lang]}</p>
              {symbolsFor(id, current.eq).length > 0 && <dl>{symbolsFor(id, current.eq).map(([k, ar, en]) => <div key={k} className="row"><dt className="mono" dir="ltr">{k}</dt><dd>{T(ar, en)}</dd></div>)}</dl>}
              {trace && trace.steps.filter((x) => x.stage === current.id).length > 1 && <select value={step} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }}>
                {trace.steps.map((x, i) => (x.stage === current.id ? <option key={i} value={i}>{x.label}</option> : null))}
              </select>}
              {alg.warning && <div className="warn">{alg.warning[lang]}</div>}
              {shown && <>
                <h3 className="mono" style={{ marginTop: 10 }}>{shown.label}</h3>
                {shown.secret && <label className="row"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />{T('إظهار القيم المعتمدة على المفتاح (تكشف معلومات عنه)', 'Show key-dependent values (they reveal information about the key)')}</label>}
                <table dir="ltr"><tbody>{shown.values.map(([k, v], i) => <tr key={i}><td className="mono">{k}</td><td className="mono">{shown.secret && !reveal ? '••••••••' : v}</td></tr>)}</tbody></table>
              </>}
            </section>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
export default CryptoLab;
