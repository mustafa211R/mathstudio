# إعداد نموذج التعرف على خط اليد (مرة واحدة)

1. افتح https://huggingface.co/breezedeus/pix2text-mfr/tree/main
2. نزّل هذه الملفات الثلاثة فقط (زر التنزيل ↓ بجانب كل ملف):
   - `encoder_model.onnx` (نحو 87 MB)
   - `decoder_model.onnx` (نحو 30 MB)
   - `tokenizer.json`
3. ضعها في المجلد `model-download` داخل المشروع، دون تغيير أسمائها.
4. في CMD داخل مجلد المشروع:

```
npm install
npm run setup:model
npm run dev
```

إن كانت الملفات في مكان آخر:

```
npm run setup:model -- "C:\Users\name\Downloads\model"
```

إن ظهرت رسالة `wrong or incomplete file` فأعد التنزيل، وإن تكررت فنزّل النسخة المثبّتة من:
https://huggingface.co/breezedeus/pix2text-mfr/tree/bea257edb2653f2ae413b084f2ac0e8299d08df0
