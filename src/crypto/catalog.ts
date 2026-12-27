/** Algorithm catalog: metadata, stages and equations. Add an algorithm by adding an entry here. */
export type Category = 'symmetric' | 'asymmetric' | 'classical' | 'encoding' | 'hash' | 'password';
export type Status = 'secure' | 'legacy' | 'educational' | 'encoding';
export interface L { ar: string; en: string }
export interface Stage { id: string; title: L; eq: string; text: L }
export interface Algorithm {
  id: string; name: string; category: Category; status: Status; ops: ('encrypt' | 'decrypt' | 'hash' | 'verify' | 'encode' | 'decode')[];
  reversible: boolean; purpose: L; needs: L; warning?: L; stages: Stage[]; ms: string;
}

const L = (ar: string, en: string): L => ({ ar, en });
const S = (id: string, ar: string, en: string, eq: string, tar: string, ten: string): Stage => ({ id, title: L(ar, en), eq, text: L(tar, ten) });

export const CATEGORY: Record<Category, L> = {
  symmetric: L('تشفير متماثل', 'Symmetric encryption'), asymmetric: L('تشفير غير متماثل', 'Public-key encryption'), classical: L('شيفرة كلاسيكية', 'Classical cipher'),
  encoding: L('ترميز (ليس تشفيراً)', 'Encoding (not encryption)'), hash: L('تجزئة أحادية الاتجاه', 'One-way hash'), password: L('تجزئة كلمات المرور', 'Password hashing'),
};
export const STATUS: Record<Status, L> = {
  secure: L('آمن عند الاستخدام الصحيح', 'Secure when used correctly'), legacy: L('قديم وغير آمن', 'Legacy — insecure'),
  educational: L('تعليمي فقط', 'Educational only'), encoding: L('لا يوفر أي سرية', 'No confidentiality'),
};

const digest = (eq: string) => S('digest', 'البصمة', 'Digest', eq, 'ناتج أحادي الاتجاه؛ لا توجد عملية فك.', 'One-way output; there is no decrypt operation.');
const sha1Stages = [
  S('pad', 'الحشو', 'Padding', 'M ‖ 1 ‖ 0…0 ‖ len₆₄  (512-bit blocks)', 'يُلحق طول الرسالة.', 'The message length is appended.'),
  S('schedule', 'جدول الرسالة', 'Message schedule', 'Wₜ = (Wₜ₋₃ ⊕ Wₜ₋₈ ⊕ Wₜ₋₁₄ ⊕ Wₜ₋₁₆) <<< 1', '80 كلمة من 16.', '80 words from 16.'),
  S('round', '80 جولة', '80 rounds', 'T = (a <<< 5) + fₜ(b,c,d) + e + Kₜ + Wₜ\ne←d; d←c; c←(b <<< 30); b←a; a←T', 'خمسة متغيرات بحجم 32 بت.', 'Five 32-bit variables.'),
  S('update', 'تحديث الحالة', 'State update', 'Hᵢ ← Hᵢ + working variable', 'تنتقل الحالة للكتلة التالية.', 'State carries to the next block.'),
  digest('digest = H₀ ‖ … ‖ H₄  (160 bit)'),
];
const sha512Stages = (out: string) => [
  S('pad', 'حشو 1024 بت', '1024-bit padding', 'M ‖ 1 ‖ 0…0 ‖ len₁₂₈', 'كتل 1024 بت وطول 128 بت.', '1024-bit blocks, 128-bit length.'),
  S('schedule', 'جدول الرسالة 64 بت', '64-bit schedule', 'Wₜ = σ₁(Wₜ₋₂) + Wₜ₋₇ + σ₀(Wₜ₋₁₅) + Wₜ₋₁₆', '80 كلمة بحجم 64 بت.', '80 words of 64 bits.'),
  S('round', '80 جولة', '80 rounds', 'T₁ = h + Σ₁(e) + Ch(e,f,g) + Kₜ + Wₜ\nT₂ = Σ₀(a) + Maj(a,b,c)', 'جمع بمعيار 2⁶⁴.', 'Addition mod 2⁶⁴.'),
  S('update', 'تحديث الحالة', 'State update', 'Hᵢ ← Hᵢ + working variable', 'قيم ابتدائية خاصة بكل نوع.', 'Each variant has its own initial values.'),
  digest(out),
];
const sha3Stages = (rate: number, bits: number) => [
  S('pad', 'حشو الإسفنجة', 'Sponge padding', `M ‖ 01 ‖ pad10*1   (r = ${rate}, c = ${1600 - rate})`, 'تقسيم إلى كتل بحجم المعدل r.', 'Split into blocks of rate r.'),
  S('absorb', 'الامتصاص', 'Absorb', 'S ← f(S ⊕ (Pᵢ ‖ 0ᶜ))', 'تُدمج كل كتلة في الحالة (1600 بت).', 'Each block is XORed into the 1600-bit state.'),
  S('permute', 'تبديل Keccak', 'Keccak permutation', 'f = (ι ∘ χ ∘ π ∘ ρ ∘ θ)²⁴', '24 جولة.', '24 rounds.'),
  S('squeeze', 'العصر', 'Squeeze', `Z = first ${bits} bits of S`, 'يؤخذ الناتج من جزء المعدل.', 'Output is read from the rate part.'),
  digest(`${bits} bit`),
];
const blake3Stages = [
  S('chunk', 'تقسيم المقاطع', 'Chunking', 'chunks of 1024 bytes = 16 blocks × 64 bytes', 'كل مقطع يُعالج مستقلاً.', 'Each chunk is processed independently.'),
  S('compress', 'دالة الضغط', 'Compression', 'v = G⁷(cv, block, t, len, flags)', '7 جولات من دالة G.', '7 rounds of G.'),
  S('tree', 'شجرة ثنائية', 'Binary tree', 'parent = compress(cv_left ‖ cv_right)', 'تُدمج قيم المقاطع أزواجاً حتى الجذر.', 'Chaining values merge in pairs up to the root.'),
  digest('root output, 256 bit'),
];

export const ALGORITHMS: Algorithm[] = [
  {
    id: 'aes', name: 'AES-256-GCM', category: 'symmetric', status: 'secure', ops: ['encrypt', 'decrypt'], reversible: true,
    purpose: L('تشفير موثّق: يحمي السرية ويكشف أي تعديل.', 'Authenticated encryption: confidentiality plus tamper detection.'),
    needs: L('كلمة مرور. المفتاح 256 بت يُشتق بـ Argon2id مع ملح عشوائي، وnonce جديد كل مرة.', 'A password. A 256-bit key is derived with Argon2id and a random salt; the nonce is fresh every time.'),
    ms: 'c = aes_encrypt("Hello", "my long password")\np = aes_decrypt(c, "my long password")',
    stages: [
      S('kdf', 'اشتقاق المفتاح', 'Key derivation', 'K = Argon2id(password, salt; t=2, m=19 MiB, p=1, 32 bytes)', 'دالة بطيئة عمداً تحوّل كلمة المرور إلى مفتاح.', 'A deliberately slow function turns the password into a key.'),
      S('input', 'كتلة العداد', 'Counter block', 'CTR₁ = nonce (96 bit) ‖ 00000002', 'في GCM لا يُشفَّر النص مباشرة بـ AES، بل تُشفَّر كتلة العداد.', 'GCM does not feed plaintext into AES; it encrypts a counter block.'),
      S('expand', 'توسيع المفتاح', 'Key expansion', 'w[i] = w[i−Nk] ⊕ g(w[i−1])   ,  Nr = 14 for AES-256', 'يُولَّد مفتاح لكل جولة من المفتاح الأصلي.', 'One round key per round is produced from the cipher key.'),
      S('ark0', 'AddRoundKey الأولي', 'Initial AddRoundKey', 's = in ⊕ RoundKey[0]', 'XOR بين الحالة (4×4 بايت) ومفتاح الجولة.', 'XOR of the 4×4 byte state with the round key.'),
      S('sub', 'SubBytes', 'SubBytes', 's′ = Affine(s⁻¹ in GF(2⁸)) ⊕ 0x63', 'استبدال غير خطي لكل بايت عبر S-box.', 'Non-linear byte substitution through the S-box.'),
      S('shift', 'ShiftRows', 'ShiftRows', 's′[r][c] = s[r][(c + r) mod 4]', 'إزاحة دائرية للصف r بمقدار r.', 'Row r is rotated left by r positions.'),
      S('mix', 'MixColumns', 'MixColumns', '[s′] = [[2,3,1,1],[1,2,3,1],[1,1,2,3],[3,1,1,2]] · [s]  in GF(2⁸)', 'خلط كل عمود. تُحذف في الجولة الأخيرة.', 'Mixes each column. Omitted in the final round.'),
      S('ark', 'AddRoundKey', 'AddRoundKey', 's = s ⊕ RoundKey[r]', 'إضافة مفتاح الجولة r.', 'Adds the key of round r.'),
      S('xor', 'XOR مع النص', 'XOR with data', 'C₁ = P₁ ⊕ AES_K(CTR₁)        (decrypt: P₁ = C₁ ⊕ AES_K(CTR₁))', 'ناتج AES هو مجرى المفتاح الذي يُدمج مع البيانات.', 'The AES output is a keystream combined with the data.'),
      S('tag', 'وسم التوثيق', 'Authentication tag', 'T = GHASH_H(AAD ‖ C ‖ lengths) ⊕ AES_K(J₀) ,  H = AES_K(0¹²⁸)', 'عند الفك يُتحقق من الوسم قبل إخراج أي نص.', 'On decryption the tag is verified before any plaintext is released.'),
    ],
  },
  {
    id: 'des', name: 'DES-CBC', category: 'symmetric', status: 'legacy', ops: ['encrypt', 'decrypt'], reversible: true,
    purpose: L('للتعليم والتوافق مع الأنظمة القديمة فقط.', 'Education and legacy compatibility only.'),
    needs: L('مفتاح 8 بايت بالضبط (56 بت فعلية) وIV عشوائي.', 'A key of exactly 8 bytes (56 effective bits) and a random IV.'),
    warning: L('DES مكسور: يمكن تجربة كل مفاتيحه عملياً. لا تستخدمه لحماية بيانات حقيقية. وهذا الوضع لا يكشف التعديل.', 'DES is obsolete: its key space can be brute-forced. Never protect real data with it. This mode also does not detect tampering.'),
    ms: 'c = des_encrypt("Hello", "8bytekey")\np = des_decrypt(c, "8bytekey")',
    stages: [
      S('ip', 'التبديل الابتدائي', 'Initial permutation', 'X = IP(P₁ ⊕ IV)', 'إعادة ترتيب بتات الكتلة (64 بت) بعد دمج IV في وضع CBC.', 'Reorders the 64 bits after CBC mixes in the IV.'),
      S('split', 'النصفان', 'Split L / R', 'L₀ ‖ R₀ = X', 'تقسيم إلى نصفين 32 بت.', 'Two 32-bit halves.'),
      S('expand', 'التوسيع E', 'Expansion E', 'E : 32 bit → 48 bit', 'تكرار بعض البتات لتطابق طول المفتاح الفرعي.', 'Some bits repeat to match the subkey length.'),
      S('keymix', 'خلط المفتاح', 'Key mixing', 'E(Rᵢ₋₁) ⊕ Kᵢ', 'XOR مع المفتاح الفرعي للجولة.', 'XOR with the round subkey.'),
      S('sbox', 'صناديق S', 'S-boxes', '8 × ( 6 bit → 4 bit )', 'المصدر الوحيد لعدم الخطية.', 'The only non-linear step.'),
      S('perm', 'التبديل P', 'Permutation P', 'f(R, K) = P(S(E(R) ⊕ K))', 'نشر مخرجات الصناديق.', 'Spreads the S-box outputs.'),
      S('swap', 'XOR وتبديل', 'XOR and swap', 'Lᵢ = Rᵢ₋₁ ,  Rᵢ = Lᵢ₋₁ ⊕ f(Rᵢ₋₁, Kᵢ)', 'بنية فيستل؛ تتكرر 16 جولة.', 'The Feistel structure, repeated 16 times.'),
      S('fp', 'التبديل النهائي', 'Final permutation', 'C₁ = IP⁻¹(R₁₆ ‖ L₁₆)', 'لاحظ تبديل النصفين قبل IP⁻¹.', 'Note the halves are swapped before IP⁻¹.'),
    ],
  },
  {
    id: 'rsa', name: 'RSA-OAEP', category: 'asymmetric', status: 'secure', ops: ['encrypt', 'decrypt'], reversible: true,
    purpose: L('تشفير رسائل قصيرة أو مفاتيح بالمفتاح العام.', 'Encrypts short messages or keys with a public key.'),
    needs: L('مفتاح عام للتشفير وخاص للفك (2048 بت فأكثر).', 'Public key to encrypt, private key to decrypt (2048 bits or more).'),
    warning: L('لا يشفّر الملفات الكبيرة مباشرة: يستخدم قسم الملفات تشفيراً هجيناً (AES للملف وRSA للمفتاح).', 'Not for large files directly: the file section uses hybrid encryption (AES for data, RSA for the key).'),
    ms: 'k = rsa_keygen(2048)\nc = rsa_encrypt("Hello", k.publicKey)\np = rsa_decrypt(c, k.privateKey)',
    stages: [
      S('keys', 'المفاتيح', 'Keys', 'n = p·q ,  e·d ≡ 1 (mod λ(n)) ,  public (n,e) , private (n,d)', 'المفتاح العام يُنشر؛ الخاص لا يُعرض ولا يُسجَّل.', 'The public key is shared; the private key is never shown in traces or logs.'),
      S('oaep', 'الحشو OAEP', 'OAEP padding', 'EM = 00 ‖ (seed ⊕ MGF(DB′)) ‖ (DB ⊕ MGF(seed))', 'حشو عشوائي يجعل تشفير النص نفسه مختلفاً كل مرة.', 'Randomised padding: the same text encrypts differently each time.'),
      S('modexp', 'الأس المعياري', 'Modular exponentiation', 'c = EMᵉ mod n            (decrypt: EM = c^d mod n)', 'العملية الرياضية الأساسية في RSA.', 'The core RSA operation.'),
      S('out', 'الناتج والتحقق', 'Output and validation', 'decrypt accepts only if the OAEP structure and label hash are valid', 'أي خطأ في الحشو يرفض العملية برسالة عامة.', 'Any padding error rejects with a generic message.'),
    ],
  },
  {
    id: 'caesar', name: 'Caesar', category: 'classical', status: 'educational', ops: ['encrypt', 'decrypt'], reversible: true,
    purpose: L('مثال تاريخي لفهم الإزاحة.', 'A historical example of shifting.'), needs: L('مقدار الإزاحة والأبجدية.', 'A shift and an alphabet.'),
    warning: L('يُكسر بتجربة كل الإزاحات. ليس أماناً حديثاً.', 'Broken by trying every shift. Not modern security.'),
    ms: 'c = caesar_encrypt("Hello", 3)\np = caesar_decrypt(c, 3)',
    stages: [
      S('map', 'حرف → رقم', 'Letter → number', 'x = position of the character in the alphabet (0 … n−1)', 'الرموز خارج الأبجدية تبقى كما هي.', 'Characters outside the alphabet stay unchanged.'),
      S('shift', 'الإزاحة', 'Shift', 'E(x) = (x + k) mod n      D(y) = (y − k) mod n', 'إضافة أو طرح بمعيار n.', 'Addition or subtraction modulo n.'),
      S('out', 'رقم → حرف', 'Number → letter', 'output = alphabet[E(x)]', 'تُحفظ حالة الأحرف.', 'Letter case is preserved.'),
    ],
  },
  {
    id: 'base64', name: 'Base64', category: 'encoding', status: 'encoding', ops: ['encode', 'decode'], reversible: true,
    purpose: L('تمثيل البايتات بنص. أي شخص يستطيع عكسه.', 'Represents bytes as text. Anyone can reverse it.'), needs: L('لا مفتاح.', 'No key.'),
    warning: L('Base64 ترميز وليس تشفيراً.', 'Base64 is encoding, not encryption.'),
    ms: 'c = base64_encode("Hello")\np = base64_decode(c)',
    stages: [
      S('bytes', 'البايتات', 'Bytes', 'b₀ b₁ b₂ …  (UTF-8)', 'يُحوَّل النص إلى بايتات.', 'Text becomes bytes.'),
      S('bits', 'البتات', 'Bits', '3 bytes = 24 bits', 'تُرصف البتات متتالية.', 'Bits are concatenated.'),
      S('six', 'مجموعات 6 بتات', '6-bit groups', '24 bits = 4 × 6 bits → table "A–Z a–z 0–9 + /"', 'كل مجموعة تمثل رمزاً من 64.', 'Each group selects one of 64 symbols.'),
      S('pad', 'الحشو =', 'Padding', 'len mod 3 = 1 → "==" ; 2 → "="', 'يجعل الطول مضاعفاً للأربعة.', 'Makes the length a multiple of four.'),
    ],
  },
  {
    id: 'sha256', name: 'SHA-256', category: 'hash', status: 'secure', ops: ['hash', 'verify'], reversible: false,
    purpose: L('بصمة للتحقق من سلامة البيانات. وحدها لا تثبت هوية المرسل.', 'Integrity fingerprint. On its own it does not authenticate the sender.'), needs: L('لا مفتاح.', 'No key.'),
    ms: 'h = sha256("abc")',
    stages: [
      S('pad', 'الحشو', 'Padding', 'M ‖ 1 ‖ 0…0 ‖ len₆₄        (multiple of 512 bits)', 'يُلحق الطول بصيغة big-endian.', 'The length is appended big-endian.'),
      S('schedule', 'جدول الرسالة', 'Message schedule', 'Wₜ = σ₁(Wₜ₋₂) + Wₜ₋₇ + σ₀(Wₜ₋₁₅) + Wₜ₋₁₆', '64 كلمة من 16.', '64 words from 16.'),
      S('round', 'جولات الضغط', 'Compression rounds', 'T₁ = h + Σ₁(e) + Ch(e,f,g) + Kₜ + Wₜ ;  T₂ = Σ₀(a) + Maj(a,b,c)\ne ← d + T₁ ;  a ← T₁ + T₂', '64 جولة على ثمانية متغيرات (جمع بمعيار 2³²).', '64 rounds over eight variables (addition mod 2³²).'),
      S('update', 'تحديث الحالة', 'State update', 'Hᵢ ← Hᵢ + working variable', 'تنتقل الحالة إلى الكتلة التالية.', 'The state carries to the next block.'),
      S('digest', 'البصمة', 'Digest', 'digest = H₀ ‖ … ‖ H₇   (256 bit)', 'أحادية الاتجاه: لا توجد عملية فك.', 'One-way: there is no decrypt operation.'),
    ],
  },
  {
    id: 'md5', name: 'MD5', category: 'hash', status: 'legacy', ops: ['hash', 'verify'], reversible: false,
    purpose: L('للتوافق القديم والتعليم فقط.', 'Legacy compatibility and education only.'), needs: L('لا مفتاح.', 'No key.'),
    warning: L('MD5 مكسور بالتصادمات. لا تستخدمه للأمان أو التوثيق.', 'MD5 is collision-broken. Do not use it for security or authentication.'),
    ms: 'h = md5("abc")',
    stages: [
      S('pad', 'الحشو', 'Padding', 'M ‖ 1 ‖ 0…0 ‖ len₆₄ (little-endian)', 'كتل 512 بت.', '512-bit blocks.'),
      S('words', 'الكلمات', 'Words', 'M₀ … M₁₅  (32 bit, little-endian)', 'تقسيم الكتلة إلى 16 كلمة.', 'The block is split into 16 words.'),
      S('r1', 'الجولة 1', 'Round 1', 'F = (B∧C) ∨ (¬B∧D)\nB ← B + ((A + F + Kᵢ + M_g) <<< sᵢ)', '16 عملية.', '16 operations.'),
      S('r2', 'الجولة 2', 'Round 2', 'G = (D∧B) ∨ (¬D∧C) ,  g = (5i+1) mod 16', '16 عملية.', '16 operations.'),
      S('r3', 'الجولة 3', 'Round 3', 'H = B ⊕ C ⊕ D ,  g = (3i+5) mod 16', '16 عملية.', '16 operations.'),
      S('r4', 'الجولة 4', 'Round 4', 'I = C ⊕ (B ∨ ¬D) ,  g = 7i mod 16', '16 عملية.', '16 operations.'),
      S('update', 'تحديث الحالة', 'State update', '(A,B,C,D) += working values', 'جمع بمعيار 2³².', 'Addition mod 2³².'),
      S('digest', 'البصمة', 'Digest', 'digest = A ‖ B ‖ C ‖ D  (128 bit, little-endian)', 'أحادية الاتجاه.', 'One-way.'),
    ],
  },
  {
    id: 'sha1', name: 'SHA-1', category: 'hash', status: 'legacy', ops: ['hash', 'verify'], reversible: false,
    purpose: L('للتوافق القديم فقط.', 'Legacy compatibility only.'), needs: L('لا مفتاح.', 'No key.'), warning: L('SHA-1 مكسور بالتصادمات.', 'SHA-1 is collision-broken.'), ms: 'h = sha1("abc")',
    stages: sha1Stages,
  },
  ...(['sha384', 'sha512'] as const).map((id): Algorithm => ({
    id, name: id === 'sha384' ? 'SHA-384' : 'SHA-512', category: 'hash', status: 'secure', ops: ['hash', 'verify'], reversible: false,
    purpose: L('بصمة سلامة من عائلة SHA-2.', 'SHA-2 family integrity fingerprint.'), needs: L('لا مفتاح.', 'No key.'), ms: `h = ${id}("abc")`,
    stages: sha512Stages(id === 'sha384' ? '384 bit (truncated, distinct IV)' : '512 bit'),
  })),
  ...(['sha3_256', 'sha3_512'] as const).map((id): Algorithm => ({
    id, name: id === 'sha3_256' ? 'SHA3-256' : 'SHA3-512', category: 'hash', status: 'secure', ops: ['hash', 'verify'], reversible: false,
    purpose: L('معيار SHA-3 (بنية الإسفنجة).', 'SHA-3 standard (sponge construction).'), needs: L('لا مفتاح.', 'No key.'), ms: `h = ${id}("abc")`,
    stages: sha3Stages(id === 'sha3_256' ? 1088 : 576, id === 'sha3_256' ? 256 : 512),
  })),
  {
    id: 'blake3', name: 'BLAKE3', category: 'hash', status: 'secure', ops: ['hash', 'verify'], reversible: false,
    purpose: L('تجزئة حديثة سريعة بشجرة كتل.', 'Modern fast tree hash.'), needs: L('لا مفتاح.', 'No key.'), ms: 'h = blake3("abc")',
    stages: blake3Stages,
  },
  {
    id: 'bcrypt', name: 'bcrypt', category: 'password', status: 'secure', ops: ['hash', 'verify'], reversible: false,
    purpose: L('لحفظ كلمات المرور والتحقق منها، لا لتشفير الملفات.', 'Stores and verifies passwords; not file encryption.'),
    needs: L('كلمة مرور (≤72 بايت) وكلفة 4–15. الملح يُولَّد تلقائياً.', 'A password (≤72 bytes) and a cost 4–15. The salt is generated.'),
    ms: 'h = bcrypt_hash("secret", 10)\nok = bcrypt_verify("secret", h)',
    stages: [
      S('input', 'كلمة المرور', 'Password', 'at most 72 bytes are used', 'لا تُعرض ولا تُسجَّل.', 'Never displayed or logged.'),
      S('salt', 'الملح والكلفة', 'Salt and cost', 'salt = 128 random bits ,  work = 2^cost', 'زيادة الكلفة بواحد تضاعف الزمن.', 'Cost +1 doubles the time.'),
      S('setup', 'إعداد Blowfish المكلف', 'Expensive key setup', 'EksBlowfishSetup(cost, salt, password): repeat 2^cost times', 'البطء مقصود لإعاقة التخمين.', 'Slowness is intentional to resist guessing.'),
      S('encrypt', 'تشفير الثابت', 'Encrypt constant', 'ctext = "OrpheanBeholderScryDoubt" encrypted 64 times', 'الناتج هو البصمة.', 'The result is the hash.'),
      S('out', 'السلسلة / التحقق', 'Encoded / verify', '$2b$cost$salt(22)hash(31)     verify: recompute with same salt and cost, compare', 'التحقق لا يستعيد كلمة المرور.', 'Verification never recovers the password.'),
    ],
  },
];
