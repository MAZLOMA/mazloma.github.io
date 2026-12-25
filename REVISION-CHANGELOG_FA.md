# فهرست اصلاحات Mazloma — QA Revision

تاریخ: ۲۵ دسامبر ۲۰۲۶

## فایل‌های تغییر‌یافته

| فایل | تغییر |
|---|---|
| `index.html` | جایگزینی محتوای متنی Ae با تصویر PNG تحویلی کاربر؛ جایگاه و ساختار سربرگ حفظ شد. |
| `style.css` | استایل تصویر Ae؛ انتقال اسلایدها بدون transitionهای متداخل CSS؛ letter-spacing تیتر Intro؛ استفاده از accent صفحه برای glow و shadow ویدیوی YouTube؛ رنگ سفید کنترل Pause. |
| `script.js` | موتور انتقال مرکزی مبتنی بر Web Animations API با جهت پویا و لغو/پاک‌سازی انیمیشن‌های قبلی؛ جداسازی `audioPlaying` از `tourPlaying`؛ کنترل پایین context-aware؛ هماهنگی دکمه Music و کنترل پایین؛ توقف/حفظ موقعیت فایل هنگام خروج و بازگشت؛ گردکردن صرفاً نمایشی مدت‌ها. |
| `content.js` | تغییر accent صفحه YouTube به `#ba323b`. |
| `asset_manifest.json` | ثبت تصویر جدید Ae در manifest. |
| `README_FA.md` | به‌روزرسانی راهنمای مدیریت محتوا، رنگ‌ها، پخش و انتقال صفحات. |
| `TEST-REPORT_FA.md` | گزارش واقعی آزمون‌های این اصلاحیه و محدودیت‌های محیط. |
| `Assets/Branding/replacement-ae-icon.png` | فایل PNG ارائه‌شده، کپی byte-for-byte و بدون دستکاری. |

## موارد عمداً دست‌نخورده

- ساختار پنج صفحه و محتوای آن‌ها.
- پس‌زمینه‌ها، پروفایل‌ها، کاور موسیقی، thumbnail و فایل MP3.
- رنگ‌های Intro، Music، Telegram و Contact.
- لینک‌های YouTube، Telegram، Instagram و Discord.
- فایل `Base/cassette_single_013.ORIGINAL.html` و همه محتوای اصلی داخل `Content/` و `Instructions/`.

## توضیح راه‌حل‌ها

1. **Ae:** تصویر جایگزین بدون تغییر artwork در مسیر Branding قرار گرفت و در سربرگ با حفظ نسبت نمایش داده می‌شود.
2. **Pause:** مشکل تنها CSS نبود؛ دکمه مرکزی پیش‌تر فقط `tourPlaying` را می‌خواند و رویداد `play` صوت به اشتباه تور را فعال می‌کرد. اکنون وضعیت صوتی مستقل (`audioPlaying`) است و هنگام نمایش Music دکمه پایین با وضعیت واقعی audio همگام می‌شود. رنگ foreground Pause نیز سفید و مستقل از accent پس‌زمینه است.
3. **YouTube accent:** مقدار مرکزی صفحه و shadow مربوط به thumbnail از `#ba323b`/`--accent` استفاده می‌کنند؛ مقدار آبی قدیمی از استایل عناصر صفحه YouTube حذف شد.
4. **Intro spacing:** فقط `.intro-heading-wrap .big-title` برابر `0.04em` دریافت کرد.
5. **Reverse transition:** حرکت‌های ورودی/خروجی برای هر انتقال از اختلاف index محاسبه می‌شوند؛ هنگام قطع انیمیشن، effectهای قبلی لغو و تمام اسلایدها به وضعیت پایدار بازمی‌گردند.
6. **Audio:** metadata مرورگر مرجع duration runtime است؛ زمان نمایشی با ceil ثانیه به `03:45` نمایش داده می‌شود، اما زمان محاسباتی بدون گردکردن باقی می‌ماند.
