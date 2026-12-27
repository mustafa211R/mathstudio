# Cryptography Lab and advanced math (stage 1)

Source: MathStudio_Advanced_Modules_AI_Spec.txt

## Commands
    npm ci
    npm run lint                  # tsc --noEmit
    npm run test:crypto
    npm run test:advanced-math
    npm run build                 # output in dist/

## Cryptography Lab (lock icon in the activity bar)
Implemented
- Text: AES-256-GCM, DES-CBC, RSA-OAEP, Caesar, Base64, bcrypt, SHA-1/256/384/512, SHA3-256/512, BLAKE3, MD5.
- Figure + equation panes, play / pause / step / back / reset, playback speed, trace export without secrets.
- Files: AES-256-GCM in 1 MB chunks, password (Argon2id) or hybrid RSA-OAEP, versioned MSEF v1 container, 256 MB limit (MAX_FILE_BYTES); file hashing and report.

Partial
- Real-value traces (first block only): AES, DES, SHA-256, MD5, Caesar, Base64. DES decryption shows the matching encryption of block 1.
- Conceptual traces (no internal values): RSA, bcrypt, SHA-1/384/512, SHA3, BLAKE3.
- AES is 256-bit GCM only (no 128/192 or other modes in the UI).
- Large files are read in chunks but the output is assembled in memory, so there is no true streaming to disk.

Not done
- Vigenere / affine / XOR / rail fence stay MS-only (no lab view).
- The lab has not been run inside the Android (Capacitor) build; its download buttons may need the Filesystem plugin there.

## MS language
Crypto: md5 sha1 sha384 sha3_256 sha3_512 aes_encrypt aes_decrypt des_encrypt des_decrypt rsa_keygen rsa_encrypt rsa_decrypt bcrypt_hash bcrypt_verify
Math:   eigen_analysis svd_analysis low_rank total_derivative ode_solve minimize monte_carlo error_analysis dft idft laplace_numeric

    c = aes_encrypt("Hello", "my long password")
    p = aes_decrypt(c, "my long password")
    k = rsa_keygen(2048)
    d = rsa_decrypt(rsa_encrypt("Hi", k.publicKey), k.privateKey)
    r = eigen_analysis([[2, 1], [1, 2]])
    s = ode_solve("y", 0, 1, 1, 0.1, "rk4")

Key derivation, RSA and bcrypt run synchronously in MS and can pause the editor for a moment (rsa_keygen longest).

## Spec part A: status (MS functions only, no dedicated screens or plots)
- A1 eigen, A3 SVD (real matrices), A8 Monte Carlo (uniform only), A12 basic error measures: basic version.
- A2 total derivative: one independent variable.
- A5 ODE: scalar initial-value problems only (no systems or boundary-value problems).
- A6 optimisation: unconstrained gradient descent only.
- A4: numeric DFT and Laplace only; no symbolic transforms.
- A7 symbolic regression, A9 complex analysis, A10 PDEs, A11 advanced statistics: not implemented in this stage.

## Changes to existing behaviour
- Fixed: `"a[b]"` inside a string was rewritten to tensor indexing.
- Fixed: `//`, `<`, `>` inside a string cut the line or turned it into an inequality.
- check-learning-coverage expects 148 data functions (was 123).

## Security notes
- Older MS helpers are unchanged: aes_gcm_encrypt derives its key with plain SHA-256 and a deterministic nonce (demo only). Use aes_encrypt for real data.
- DES, MD5, SHA-1, Caesar are not for protecting real data.
- Passwords and keys written in a worksheet are saved with the worksheet; rsa_keygen prints the private key in results.
- Nothing here has had an independent security audit.

## Dependencies added
node-forge (DES, synchronous RSA-OAEP for MS), bcryptjs (bcrypt), @types/node-forge (dev).
@noble/hashes and @noble/ciphers were already present.

## Files
New: src/crypto/*, src/components/CryptoLab.{tsx,css}, src/engine/advancedMath.ts, scripts/test-crypto.ts, scripts/test-advanced-math.ts
Edited: App.tsx, ActivityBar.tsx, evaluate.ts, dataFunctions.ts, functionDocs.ts, check-learning-coverage.ts, package.json, package-lock.json
