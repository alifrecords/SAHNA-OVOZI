# Sahna Ovozi — onlayn tizim: sinov, tariflar, to'lov va admin

Tuzilish **Daftar Azimxodjayev** bilan bir xil: sayt va server — **Cloudflare Pages** (bepul), baza — **D1**, to'lov cheklari — **Telegram bot**, admin sahifaga **GitHub tokeni** bilan kiriladi.

| Qism | Fayl / joy | Vazifasi |
| --- | --- | --- |
| Sayt (PWA) | `web/` | Pult — brauzerda ishlaydi, PC va telefonga "O'rnatish" mumkin |
| Admin | `web/admin.html` → `/admin` | Foydalanuvchilar, to'lovlar, kodlar, karta, tariflar, sinov muddati, bot |
| Server | `functions/api/` | `config`, `license`, `hello` (ochiq) · `admin/*`, `tg/hook` (himoyalangan) |
| O'rnatiladigan dastur | Windows / macOS release | Xuddi shu serverga ulanadi (`https://sahna-ovozi.pages.dev`) |

## Qanday ishlaydi

| Qadam | Kim | Nima bo'ladi |
| --- | --- | --- |
| 1 | Foydalanuvchi | Pultni ochadi — **1 kunlik sinov** boshlanadi (hamma imkoniyat ochiq) |
| 2 | Pult | Qurilma kodi `SO-XXXX-XXXX-XXXX` yaratiladi, serverga holat yuboriladi (admin "Foydalanuvchilar"da ko'radi) |
| 3 | Sinov tugaydi | Pult yopiladi (loyihalar joyida, Bosh sahifadan ochiladi), tarif oynasi chiqadi |
| 4 | Foydalanuvchi | **Telegram orqali to'lash** → bot tarif, karta raqami va summani beradi → pul o'tkazib chek rasmini yuboradi |
| 5 | Bot → Siz | Chek **Tasdiqlash / Rad etish** tugmalari bilan Telegramingizga keladi |
| 6 | Siz | Kartaga tushganini tekshirib **Tasdiqlash** |
| 7 | Server → Pult | Shu qurilmaga imzolangan litsenziya — pult **o'zi faollashadi** (1–2 daqiqa), kod botda ham keladi |

Tariflar (admin sahifada o'zgartiriladi): **Standart** 25 000 so'm / 30 kun — to'liq pult; **Pro** 49 000 so'm / 30 kun — + ASIO / tashqi karta, Audioni sozlash (Maximizer, Normalize, Envelope, Avto balans), quloqchin (monitor) chiqishi.

## 1. Cloudflare Pages loyihasi (bir marta)
1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → `SAHNA-OVOZI`.
2. Project name: **`sahna-ovozi`** (manzil `https://sahna-ovozi.pages.dev` bo'ladi — o'rnatilgan dastur shu manzilga ulanadi).
3. Framework: **None** · Build command: **bo'sh** · Build output directory: **`web`** → **Save and Deploy**.

> Nom band bo'lsa boshqa nom bering; keyin pultda 💎 → **Server** tugmasi orqali yangi manzilni kiriting (yoki menga ayting — standart manzilni almashtirib beraman).

## 2. D1 bazasi
Settings → **Bindings** → **Add** → **D1 database** → Variable name: **`DB`** → Daftar ishlatayotgan bazani tanlang (yoki yangisini yarating). Jadvallar `so_` bilan boshlanadi — Daftar jadvallariga (`df_`) tegmaydi. Jadvallar o'zi yaratiladi.

## 3. Imzo kaliti (muhim)
Settings → **Variables and Secrets** → **Add** → nomi **`SAHNA_PRIV`**, turi **Secret**, qiymati: **SAHNA-ADMIN-KALIT.txt** ichidagi matn (to'liq, `{"kty":"EC",…}`).
Kalitni hech qachon GitHub'ga yuklamang. Keyin: **Deployments → Retry deployment**.

## 4. Admin tokeni
github.com/settings/personal-access-tokens → `az-admin` tokeni → **Edit** → *Only select repositories* ga **SAHNA-OVOZI** ni qo'shing → **Contents: Read and write**. Daftar, AZ-ARENA va boshqa admin sahifalardagi bitta token.

## 5. Admin sahifa — `https://sahna-ovozi.pages.dev/admin`
1. Tokenni kiriting.
2. **To'lov kartasi** — raqam, egasi, tizim (UZCARD / HUMO / VISA) → saqlash.
3. **Telegram bot** — @BotFather → `/newbot` (Sahna Ovozi uchun **alohida** bot; Daftar boti boshqa saytga ulangan) → token → **Botni ulash** → **Bog'lash** (havolani telefonda oching, START).
4. **Tariflar** va **Sinov muddati (kun)** — kerak bo'lsa o'zgartiring.

## 6. Online SFX Bank — Freesound kaliti (ixtiyoriy)
Bank kalitsiz ham ishlaydi (Openverse orqali). Ko'proq va aniqroq natija uchun:
1. freesound.org da ro'yxatdan o'ting → **freesound.org/apiv2/apply** → ariza (nomi: Sahna Ovozi) → **Client secret/Api key** ni nusxalang.
2. Cloudflare → `sahna-ovozi` → Settings → **Variables and Secrets** → **Add** → nomi **`FREESOUND_KEY`**, turi **Secret**, qiymati — shu kalit.
3. **Deployments → Retry deployment**.

## 7. Kompyuter dasturini yuklab olish (repozitoriya yopiq bo'lgani uchun — majburiy)
Repozitoriya **private**, shuning uchun Windows / macOS o'rnatuvchilari sayt orqali beriladi (`/api/dl`). Buning uchun:
1. github.com/settings/personal-access-tokens → **Generate new token** (Fine-grained) → nomi `sahna-dl`, muddati — 1 yil.
2. *Only select repositories* → **SAHNA-OVOZI** → Permissions → **Contents: Read-only** → **Generate**.
3. Cloudflare → `sahna-ovozi` → Settings → **Variables and Secrets** → **Add** → nomi **`GH_DL_TOKEN`**, turi **Secret**, qiymati — shu token.
4. **Deployments → Retry deployment**. Tekshirish: `https://sahna-ovozi.pages.dev/api/dl?f=Sahna-Ovozi-Windows.zip` yuklab olishni boshlashi kerak.

Token muddati tugasa, yuklab olish sahifasi «vaqtincha yopiq» deydi — yangi token yaratib, shu Secret'ni almashtiring.

## 8. ☁ Bulut — loyihalarni onlayn saqlash (majburiy, 1 marta)
Uyda boshlangan ishni ishxonada davom ettirish uchun loyihalar va ovoz fayllari **Cloudflare R2** omborida saqlanadi (10 GB gacha bepul).
1. dash.cloudflare.com → **R2 Object Storage** → (birinchi marta: **Purchase R2 / Enable** — bepul tarif, karta so'ralishi mumkin, 10 GB gacha pul yechilmaydi) → **Create bucket** → nomi **`sahna-ovozi-bulut`** → Create.
2. **Workers & Pages** → `sahna-ovozi` → **Settings → Bindings → Add → R2 bucket** → Variable name: **`BULUT`** → bucket: `sahna-ovozi-bulut` → Save.
3. **Deployments → Retry deployment**.
4. Tekshirish: pultda **☁ Bulut** → Ro'yxatdan o'tish → «Joriy loyihani bulutga yuklash». «Bulut ombori hali ulanmagan» chiqsa — 2-qadamni tekshiring.

| Sozlama | Qayerda |
| --- | --- |
| Har akkauntga joy (standart 2 GB) | D1 → `so_kv` jadvali, `k = cloud_quota_mb` (masalan `5120` = 5 GB) yoki bitta akkauntga: `so_cu.quota` (baytda) |
| Parolni tiklash | Telegram botda: `/parol login yangi_parol` |
| Qurilmalar soni | Akkauntga 3 ta (`functions/api/_cloud.js` → `MAX_DEVICES`) — bitta to'lov shu qurilmalarning hammasida ishlaydi |

## Admin imkoniyatlari
| Bo'lim | Nima qiladi |
| --- | --- |
| Statistika | Kutilayotgan to'lov, to'lagan, sinovda, bugun kirgan, jami qurilma, oylik va jami tushum |
| Foydalanuvchilar | Har bir qurilma: holat (sinov / faol / tugagan / onlayn), tarif va muddat, birinchi va oxirgi kirish, versiya, platforma, til; **Kod berish** |
| To'lovlar | Chek rasmi, **Tasdiqlash / Rad** |
| Qo'lda kod | Qurilma kodi + tarif → kod (muddat mavjud muddat ustiga qo'shiladi) |
| Berilgan kodlar | Ro'yxat, **Bekor** qilish |
| Telegram buyruqlari | `/kutilayotgan`, `/kod PRO SO-XXXX-XXXX-XXXX`, `/karta 8600… Ism` |

Pultning o'zida 💎 → **Admin** → GitHub tokeni: shu qurilmada hamma imkoniyat ochiladi (token saqlanmaydi).

## Eslatma
- Litsenziya imzolangan va qurilmada **internetsiz** tekshiriladi; internet bo'lmasa ham pult muddati tugaguncha ishlaydi.
- Foydalanuvchi ma'lumotlari (loyihalar, ovozlar) serverga faqat foydalanuvchi **☁ Bulut** ga kirib, loyihani bulutga yuklasa yuboriladi (o'z akkauntida, boshqalar ko'rmaydi). Aks holda — faqat qurilma kodi, versiya, platforma, til va litsenziya holati.
- Claude ichidagi (artifakt) nusxa — egasining ko'rib chiqish nusxasi, unda to'lov so'ralmaydi.
- Muammo: "D1 ulanmagan" → 2-bo'lim; "SAHNA_PRIV o'rnatilmagan" → 3-bo'lim, keyin Retry deployment.
