# P0 Cloud Sandbox

Local Demo และ Cloud Sandbox ใช้ URL และแหล่งข้อมูลคนละชุด Local Demo ยังเล่นได้ครบตามคู่มือหลัก

## สิ่งที่พร้อมรันทดสอบเมื่อมี Supabase sandbox

- Guest แบบ Supabase Anonymous, Starter Pack ครั้งเดียว, ผูกอีเมลกับ Auth ID เดิม, เข้าใช้บัญชีเดิมผ่าน OTP และโหลด world/inventory จาก Supabase แยกจาก Local Demo
- RPC สำหรับสร้างและอ่าน world, วาง/ย้าย/หมุน/เก็บการ์ด, บันทึกภาษาและสถานะ Tutorial ตรวจเจ้าของและ revision ฝั่ง PostgreSQL
- Camera Preview บันทึก WebM/MP4 5–15 วินาที สูงสุด 20 MB โดยปิดไมโครโฟน เล่นพรีวิวและลบทิ้งได้ เก็บเป็น object URL ในเบราว์เซอร์
- ตัวทดสอบ Gemini ผ่าน OpenRouter สำหรับ **คลิปจัดฉากที่ไม่มีข้อมูลระบุตัวบุคคล** แยกจากหน้าผู้เล่นและการให้ EP

## ตั้งค่า Cloud Sandbox

1. ใช้ Supabase project สำหรับทดสอบที่ได้รับอนุญาต ตั้ง Anonymous Sign-ins และ email verification จากนั้นเพิ่ม `http://127.0.0.1:4180/` ใน redirect allowlist ใช้อีเมลทดสอบเท่านั้น หากทดสอบด้วย OTP ให้อีเมล template แสดง Token ส่วน flow จากลิงก์ยืนยันให้เปิดในเบราว์เซอร์เดิม
2. ใช้ migrations ทั้งสองไฟล์ตามลำดับใน project **sandbox เท่านั้น** เมื่อได้รับอนุญาตให้แก้ฐานข้อมูลนั้น เก็บ `w2w_private` เป็น schema ภายใน Data API เข้าถึง RPC wrappers ใน `public` สิทธิ์ของ wrapper ตรวจ Auth ID และ ownership ในฐานข้อมูล
3. คัดลอก `.env.example` เป็น `.env.sandbox` แล้วใส่ URL และ **publishable key** ของ sandbox โดยไม่ใช้ service role ในหน้าเว็บ

~~~powershell
npm ci
npm run build
node --env-file=.env.sandbox server/index.mjs
~~~

เปิด [Cloud Sandbox](http://127.0.0.1:4180/) และเลือก **Settings → Link email to this save** เพื่อผูก Guest ปัจจุบัน บัญชีเดิมเปิดเซฟของบัญชีเดิมด้วย OTP โดยไม่รวม inventory จาก Guest การผูก Guest กับอีเมลที่ถูกใช้แล้วต้องจบด้วยข้อขัดแย้งของ Auth และคงเซฟเดิม เก็บกติกาการรวมเซฟไว้รอ Owner อนุมัติ วิธีทดสอบข้ามอุปกรณ์คือเข้าอีเมลบัญชีเดิมบนอีกเบราว์เซอร์ที่เข้าถึง deployment sandbox เดียวกัน Local Demo save ถูกแยกและไม่นำไป migrate เข้า Cloud

## ทดลองคลิปจัดฉากผ่าน OpenRouter

ก่อนใช้บริการ ให้อนุมัติวงเงิน ผู้ให้บริการและนโยบาย retention เปิดใช้คีย์ใหม่ผ่าน environment ฝั่งเครื่อง เฉพาะคลิปจัดฉากที่ตรวจเองแล้วว่าไม่มีใบหน้า เสียง ข้อมูลผู้เล่น หรือ metadata ระบุตัวบุคคล ตั้ง `W2W_ALLOW_SYNTHETIC_OPENROUTER=1` เฉพาะรอบทดสอบ ตัว CLI ส่งคลิปเมื่อ invocation ระบุ `--synthetic` และจำกัด provider, ZDR, schema กับ timeout

~~~powershell
node --env-file=.env.sandbox server/check-synthetic-ai.mjs --synthetic "D:\path\fixture.webm"
~~~

ตัวทดสอบใช้ FFmpeg จาก `W2W_FFMPEG_PATH` หรือ PATH แปลง MP4/WebM เป็น MP4 โดยตัดเสียงและ metadata ต้นทาง จากนั้นแสดง verdict, เวลา, จำนวนโทเคนและ `costUsd` ที่ OpenRouter รายงาน ค่า null หมายถึงไม่มีข้อมูลต้นทุนในผลตอบกลับ ตัวทดสอบ CLI ไม่ส่งผลเข้า Wallet

## Verification สำหรับผู้เล่นใน Cloud

เซิร์ฟเวอร์รองรับรับคลิปจากบัญชีที่ยืนยันแล้วผ่าน HTTPS หรือ localhost ใช้ไฟล์ชั่วคราวที่อยู่นอก public directory และลบหลังแปลง รวมถึงกวาดไฟล์ค้างอายุเกิน 1 ชั่วโมงทุก 5 นาทีขณะ worker ทำงาน โหมดนี้ใช้ที่เก็บไฟล์ชั่วคราวของ worker ไม่ได้สร้าง Supabase Storage bucket

เปิด `W2W_ENABLE_REAL_VERIFICATION=1` เฉพาะหลังทดสอบจัดฉากผ่านและอนุมัติขั้นตอนใช้ข้อมูลจริง ต้องมี `W2W_SUPABASE_SERVER_KEY` ฝั่งเซิร์ฟเวอร์, คีย์ OpenRouter ใหม่, ผู้ให้บริการที่อนุมัติ และ FFmpeg ที่รองรับ H.264 เวอร์ชันกติการางวัลใน Sandbox ต้องระบุ `capHandling`, `incorrectRule`, `timezone`, `dailyMaxSubmissions` และ `replayHours` ภายใต้ `verificationRewards` ใช้เฉพาะค่าที่อนุมัติแล้ว

## ข้อจำกัดปัจจุบัน

ลง migrations ทั้ง 5 รายการใน Supabase Sandbox แล้ว วงล้อและธุรกรรมให้ EP รอชุดกติกาที่อนุมัติและเผยแพร่ในฐานข้อมูล Expansion และ Real Verification ยังปิด Anonymous Sign-ins ยังปิด ผล OTP จริงและการเรียก OpenRouter ด้วยคีย์จริงยังอยู่ในสถานะ NOT RUN ระดับสิทธิ์สาธารณะและ production rollout แยกจาก sandbox

- [Supabase Anonymous Sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous) · [OpenRouter Video Inputs](https://openrouter.ai/docs/guides/overview/multimodal/videos)
