# เปิด Production Build และเตรียม Deployment

## เปิด Production Build แบบ Local Demo

~~~powershell
Set-Location D:\hackathon\game
npm ci
npm run build
npm start
~~~

เปิด **http://127.0.0.1:4173** Node ทำหน้าที่ให้บริการไฟล์จาก `dist` และ API จาก origin เดียวกัน หากรัน `npm run dev` อยู่ พอร์ตนี้มี Backend ทำงานอยู่แล้วและสามารถเสิร์ฟ `dist` ล่าสุดได้

รองรับ env ฝั่งเซิร์ฟเวอร์ `W2W_PORT` (ค่าเริ่มต้น 4173) และ `W2W_DB_PATH` (ค่าเริ่มต้น `data/demo.sqlite`) พาธที่สัมพันธ์กับเครื่องขึ้นอยู่กับ working directory ทำ snapshot ด้วยการปิดเซิร์ฟเวอร์อย่างเรียบร้อยก่อนสำรองไฟล์ SQLite หากต้อง rollback ให้คืน build รุ่นก่อนพร้อมฐานข้อมูลสำรองที่เข้ากันได้ แล้วทดสอบ Guest, Spin และ Reload

## เว็บ HTTPS แบบทดสอบ

บน Render ให้เชื่อม GitHub repo ของเกมแล้วสร้าง Blueprint จาก [render.yaml](render.yaml) ที่ราก repo ไฟล์นี้สร้าง Web Service แบบ Free โดยใช้ Dockerfile และตรวจสุขภาพที่ `/api/health` กรอก URL และ publishable key ของ Supabase ทดสอบใน Render รอบแรกให้ตรวจว่าเว็บและ Auth ใช้งานได้ จากนั้นค่อยตั้งตัวแปรเปิด Scan ตามขั้นตอนด้านล่าง

ชุดนี้ใช้ [Dockerfile](Dockerfile) ให้ Node 24 เสิร์ฟหน้าเกมและ `/api` จากบริการเดียวกัน พร้อม FFmpeg สำหรับตรวจคลิป เหมาะกับโฮสต์ที่รันคอนเทนเนอร์และมี HTTPS ด้านหน้า ส่งคลิปได้โดยตรงถึงเซิร์ฟเวอร์ รองรับขนาดสูงสุด 20 MB เมื่อโฮสต์และตัวกลางอนุญาต หากเลือกเสิร์ฟหน้าเว็บแยกด้วย Vercel ต้องต่อ API เพิ่ม

1. เลือก Supabase สำหรับทดสอบที่ได้รับอนุญาต ใช้ migrations ตามลำดับใน [supabase/migrations](supabase/migrations) ให้จบที่ `20261203143000_web_readiness.sql` ไฟล์สุดท้ายคืนรางวัล Special Item ตาม D13 และเพิ่มประวัติให้ดูได้เฉพาะเจ้าของบัญชี แยกเซฟ Demo จากฐานข้อมูลออนไลน์
2. ตั้ง Supabase Auth ให้ส่งอีเมลยืนยัน เพิ่ม URL ของเว็บ HTTPS ใน Site URL และ Redirect URLs ตั้ง SMTP และเทมเพลต OTP หากจะใช้รหัสตัวเลข ทดสอบทั้งสมัครใหม่ เข้าใช้บัญชีเดิม และ Guest ถ้าเปิด Anonymous Sign-ins ตรวจว่าการลงชื่อเข้าใช้ด้วยอีเมลและหน้า Scan ใช้ผู้เล่นคนเดียวกัน ดู [อีเมล OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) และ [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. ตั้ง `W2W_SUPABASE_URL` และ `W2W_SUPABASE_PUBLISHABLE_KEY` ในโฮสต์ อิมเมจตั้ง `W2W_MODE=cloud-sandbox` และ `W2W_HOST=0.0.0.0` ไว้ ใช้พอร์ต 4180 หรือพอร์ตจาก `PORT` ของโฮสต์ ตั้ง health check เป็น `GET /api/health` และให้ผู้ให้บริการโฮสต์จัดการ HTTPS
4. เปิดการตรวจคลิปเมื่ออนุมัติแล้ว ตั้ง `W2W_ENABLE_REAL_VERIFICATION=1` กับ `W2W_SUPABASE_SERVER_KEY` ในตัวจัดการความลับของโฮสต์ ถ้าเลือก Gemini โดยตรงให้ตั้ง `W2W_VERIFICATION_PROVIDER=gemini` และ `GEMINI_API_KEY` ถ้าเลือก OpenRouter ให้ตั้ง `W2W_VERIFICATION_PROVIDER=openrouter` และค่า OpenRouter ตาม [คู่มือทดสอบ](P0-SANDBOX.md) ต้องเผยแพร่ชุดกติกา EP และพูลรางวัลที่ได้รับอนุมัติใน Supabase ด้วย
5. เปิดลิงก์แบบจำกัดผู้ทดสอบก่อน แล้วลองบน Android และ iPhone ตั้งแต่เข้าอีเมล → เปิดกล้อง → ส่งคลิปจัดฉาก → รับ EP → ตรวจประวัติ → เปิดเซฟบนอีกเครื่อง

ตรวจข้อจำกัดขนาดคำขอและเวลารอของโฮสต์ก่อนเปิด Scan ตั้งค่า health check แยกจากการตรวจ AI และทดสอบกับวิดีโอจัดฉากที่ไม่มีข้อมูลส่วนบุคคล เริ่มเปิดการตรวจจริงหลังยืนยันโควตา ค่าใช้จ่าย และกติกา EP

บัญชีที่เคยสมัครในเบราว์เซอร์ของ Demo รุ่นเก่าต้องสมัครใหม่ผ่านระบบที่จะใช้งาน หน้าเว็บออนไลน์ใช้ Supabase Auth และฐานข้อมูลแยกจากเซฟในเครื่อง เมื่อเปิด Demo รุ่นนี้ รหัสผ่านที่เคยเก็บอยู่ในเบราว์เซอร์จะถูกลบจากโปรไฟล์เดิม

ทดลองอิมเมจในเครื่องจากโฟลเดอร์เกมโดยใช้ไฟล์ env ส่วนตัวที่ Git ไม่ติดตาม

~~~powershell
docker build -t waste-to-world-web .
docker run --rm -p 127.0.0.1:4180:4180 --env-file .env.web waste-to-world-web
Invoke-RestMethod http://127.0.0.1:4180/api/health
~~~

ระยะถัดไปหลังเว็บทดสอบผ่านจึงเพิ่ม PWA ที่เว็บ HTTPS เดิม ยังไม่มีการเผยแพร่หรือแก้ฐานข้อมูลออนไลน์ในรอบเตรียมชุดนี้
