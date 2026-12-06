# B.almeter VIP — نظام الدعوات وإدارة المعارض

مشروع متكامل لإدارة الدعوات الرقمية وتشغيل المعارض العقارية (الاستقبال، جلسات السيلز، العمولات، ولوحة التقارير).

## هيكل المشروع وتوزيع المهام (3 مطورين)

تم تقسيم المشروع إلى 3 أجزاء مستقلة تماماً بدون أي تعارض في الملفات (Zero Merge Conflicts) لرفعها على GitHub:

### 1. المطور الأول — واجهات المستخدم والتصميم (UI/UX & Layout)
* `index.html` — هيكل واجهة نظام الدعوات الموحد
* `index2.html` — هيكل واجهة نظام إدارة المعارض
* `css/invitations.css` — تنسيقات وتصميم نظام الدعوات
* `css/exhibitions.css` — تنسيقات وتصميم نظام المعارض
* `README.md` — توثيق المشروع

### 2. المطور الثاني — برمجة نظام الدعوات (Invitations Engine & Admin)
* `js/invitations-core.js` — إدارة الحالة، IndexedDB، المزامنة السحابية، التحقق من الأرقام ومنع التكرار، ومحرك رسم الكروت (Canvas)
* `js/invitations-admin.js` — لوحة تحكم المدير، التقرير المجمع، محرك طباعة PDF، إدارة التيمات، والنسخ الاحتياطي

### 3. المطور الثالث — برمجة نظام المعارض (Exhibitions Core & Analytics)
* `js/exhibitions-core.js` — المزامنة السحابية، نظام الاستقبال متعدد الخطوات، جلسات السيلز، وحساب العمولات
* `js/exhibitions-admin.js` — لوحة الإدارة، الرادار الحي، سجل الغائبين والصفقات، مركز تصدير Excel/PDF/WhatsApp، والإعدادات

## طريقة الدمج والتشغيل على GitHub
1. يقوم كل مطور بعمل `git pull` ثم إضافة ملفاته في المجلد الرئيسي للمستودع (Repository Root).
2. يقوم كل مطور بعمل `git add .` ثم `git commit` ثم `git push` (أو عبر Branch و Pull Request).
3. بعد رفع الأجزاء الثلاثة، يكون هيكل المستودع كالتالي:
```text
├── index.html
├── index2.html
├── README.md
├── css/
│   ├── invitations.css
│   └── exhibitions.css
└── js/
    ├── invitations-core.js
    ├── invitations-admin.js
    ├── exhibitions-core.js
    └── exhibitions-admin.js
```
4. افتح `index.html` لنظام الدعوات، أو `index2.html` لنظام إدارة المعارض.
