/** Diagram extras (round loops, key route) and symbol glossaries. */
export interface Route { loops?: { from: string; to: string; label: string }[]; key?: { label: string; to: string[] } }
const loop = (from: string, to: string, label: string) => ({ from, to, label });
export const ROUTES: Record<string, Route> = {
  aes: { loops: [loop('sub', 'ark', '×14')], key: { label: 'K', to: ['ark0', 'ark'] } },
  des: { loops: [loop('expand', 'swap', '×16')], key: { label: 'K₁…K₁₆', to: ['keymix'] } },
  sha256: { loops: [loop('round', 'round', '×64')] },
  sha1: { loops: [loop('round', 'round', '×80')] },
  sha384: { loops: [loop('round', 'round', '×80')] },
  sha512: { loops: [loop('round', 'round', '×80')] },
  sha3_256: { loops: [loop('permute', 'permute', '×24')] },
  sha3_512: { loops: [loop('permute', 'permute', '×24')] },
  blake3: { loops: [loop('compress', 'compress', '×7')] },
};
type G = [string, string, string];
const sha: G[] = [['M', 'الرسالة', 'message'], ['len₆₄', 'طول الرسالة بالبتات (64 بت)', '64-bit message length'], ['len₁₂₈', 'طول الرسالة بالبتات (128 بت)', '128-bit message length'], ['Wₜ', 'كلمة الجدول للجولة t', 'schedule word t'], ['Kₜ', 'ثابت الجولة t', 'round constant t'], ['Hᵢ', 'كلمة الحالة i', 'state word i'], ['Σ₀', 'خلط دورانات a', 'rotation mix of a'], ['Σ₁', 'خلط دورانات e', 'rotation mix of e'], ['σ₀', 'دوران وإزاحة', 'rotate/shift mix'], ['σ₁', 'دوران وإزاحة', 'rotate/shift mix'], ['Ch', 'دالة الاختيار', 'choose function'], ['Maj', 'دالة الأغلبية', 'majority function'], ['fₜ', 'دالة منطقية حسب الجولة', 'round-dependent boolean function'], ['T', 'قيمة مؤقتة', 'temporary'], ['T₁', 'مجموع مؤقت', 'temporary sum'], ['T₂', 'مجموع مؤقت', 'temporary sum'], ['‖', 'دمج متسلسل', 'concatenation'], ['⊕', 'XOR', 'XOR'], ['<<<', 'دوران لليسار', 'rotate left']];
const sponge: G[] = [['M', 'الرسالة', 'message'], ['S', 'الحالة (1600 بت)', '1600-bit state'], ['f', 'تبديل Keccak', 'Keccak permutation'], ['Pᵢ', 'الكتلة i بعد الحشو', 'padded block i'], ['r', 'المعدل', 'rate'], ['c', 'السعة', 'capacity'], ['Z', 'الناتج', 'output'], ['θ', 'خلط الأعمدة', 'column mixing'], ['ρ', 'دوران المسارات', 'lane rotation'], ['π', 'تبديل المواقع', 'lane permutation'], ['χ', 'خطوة لاخطية', 'non-linear step'], ['ι', 'إضافة ثابت الجولة', 'round constant'], ['⊕', 'XOR', 'XOR']];
export const GLOSSARY: Record<string, G[]> = {
  des: [['IP', 'التبديل الابتدائي', 'initial permutation'], ['FP', 'التبديل النهائي', 'final permutation'], ['L', 'النصف الأيسر', 'left half'], ['R', 'النصف الأيمن', 'right half'], ['E', 'توسيع 32 إلى 48 بت', 'expansion 32→48'], ['K', 'المفتاح الفرعي (سري)', 'subkey (secret)'], ['S', 'صناديق الاستبدال', 'S-boxes'], ['P', 'التبديل P', 'permutation P'], ['f', 'دالة الجولة', 'round function'], ['⊕', 'XOR', 'XOR']],
  rsa: [['n', 'المعيار p·q (عام)', 'modulus (public)'], ['e', 'الأس العام', 'public exponent'], ['d', 'الأس الخاص (سري)', 'private exponent (secret)'], ['p', 'عدد أولي (سري)', 'secret prime'], ['q', 'عدد أولي (سري)', 'secret prime'], ['m', 'الرسالة بعد OAEP', 'encoded message'], ['c', 'النص المشفر', 'ciphertext'], ['mod', 'باقي القسمة', 'remainder']],
  bcrypt: [['salt', 'ملح 128 بت (غير سري)', '128-bit salt'], ['cost', 'عامل الكلفة', 'work factor'], ['password', 'كلمة المرور (سرية)', 'password (secret)'], ['ctext', 'النص الثابت المشفر', 'encrypted constant']],
  caesar: [['x', 'موقع الحرف', 'letter position'], ['k', 'مقدار الإزاحة', 'shift'], ['n', 'طول الأبجدية', 'alphabet size'], ['mod', 'باقي القسمة', 'remainder']],
  base64: [['=', 'حشو الناتج', 'output padding']],
  sha256: sha, sha1: sha, sha384: sha, sha512: sha, sha3_256: sponge, sha3_512: sponge,
  blake3: [['cv', 'قيمة التسلسل', 'chaining value'], ['t', 'عداد المقطع', 'chunk counter'], ['len', 'طول الكتلة', 'block length'], ['flags', 'أعلام موقع الكتلة', 'domain flags'], ['G', 'دالة الخلط', 'mixing function']],
  md5: [['M', 'الرسالة', 'message'], ['A', 'كلمة حالة', 'state word'], ['B', 'كلمة حالة', 'state word'], ['C', 'كلمة حالة', 'state word'], ['D', 'كلمة حالة', 'state word'], ['Kᵢ', 'ثابت العملية i', 'constant i'], ['M_g', 'كلمة الرسالة g', 'message word g'], ['sᵢ', 'مقدار الدوران', 'rotation amount'], ['g', 'رقم الكلمة', 'word index'], ['∧', 'AND', 'AND'], ['∨', 'OR', 'OR'], ['¬', 'NOT', 'NOT'], ['⊕', 'XOR', 'XOR']],
  aes: [['K', 'المفتاح المشتق (سري)', 'derived key (secret)'], ['salt', 'ملح عشوائي (غير سري)', 'random salt (not secret)'], ['nonce', 'رقم لا يتكرر (غير سري)', 'unique value (not secret)'], ['CTR₁', 'أول كتلة عداد', 'first counter block'], ['t', 'عدد تمريرات Argon2', 'Argon2 passes'], ['m', 'ذاكرة Argon2', 'Argon2 memory'], ['p', 'التوازي', 'parallelism'], ['‖', 'دمج متسلسل', 'concatenation'], ['⊕', 'XOR', 'XOR']],
};
/** Entries whose symbol occurs in the equation as a whole token. */
export const symbolsFor = (alg: string, eq: string): G[] =>
  (GLOSSARY[alg] ?? []).filter(([s]) => new RegExp(`${/^[A-Za-z]/.test(s) ? '(?<![A-Za-z])' : ''}${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/[A-Za-z]$/.test(s) ? '(?![A-Za-z_])' : ''}`).test(eq));
