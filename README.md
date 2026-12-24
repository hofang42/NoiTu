# Bot Discord nối từ (Việt + Anh)

Nhắn từ vào kênh, bot thả dấu tick xanh (động) nếu đúng, dấu X đỏ (động) nếu sai. Mỗi kênh một ngôn ngữ, không giới hạn thời gian. Khi sai, bot trả lời kèm lý do.

Từ đã dùng bị khoá trong 50 lượt đúng tiếp theo của kênh (tính cả qua ván mới), sau đó dùng lại được. Hết từ nối được thì người vừa nối thắng.

Khi hết lựa chọn trong dữ liệu có sẵn, từ server thêm và kết quả đã lưu, bot tìm thêm trên Wiktionary theo tiếng cuối hoặc chữ cái cuối. Nếu gặp lỗi và chưa xác định được đường nối, bot báo ⚠️ và chờ người chơi gửi lại trước khi tính điểm.

Bấm reaction ❓ ngay dưới từ đúng để bot trả lời trong kênh. Bot tra cả hai nguồn, gộp nghĩa có cùng nội dung và hiện tối đa bốn nghĩa với liên kết đến từng nguồn tương ứng. Khi tra online tiếng Anh, bot loại các mục chỉ có tên riêng, trừ tên tháng và ngày trong tuần.

Kênh tiếng Anh có thêm luật: mỗi ván đếm số từ kết thúc bằng từng chữ cái (tính cả từ mở đầu), ai nối từ làm một chữ đạt 10 lần thì thắng. Bot thả số đếm ngay sau tick.

## Cài đặt

1. Vào https://discord.com/developers/applications → **New Application** → mục **Bot**:
   - bấm **Reset Token** rồi chép token (không chia sẻ cho ai);
   - bật **Message Content Intent** (bắt buộc, nếu không bot không đọc được tin nhắn).
2. Mục **OAuth2 → URL Generator**: chọn scope `bot`, `applications.commands`; chọn quyền View Channels, Send Messages, Add Reactions, Read Message History. Mở link được tạo để mời bot vào server.
3. Cần Node.js 24 trở lên. Chép `.env.example` thành `.env`, điền token, rồi chạy:

```
npm install
npm start
```

4. Trong Discord: `/noitu batdau` ở kênh muốn chơi (một kênh cho tiếng Việt, một kênh cho tiếng Anh).

## Lệnh

| Lệnh | Tác dụng |
|---|---|
| `/noitu batdau` | Mở ván, chọn ngôn ngữ |
| `/noitu dung` | Dừng ván |
| `/noitu themtu` | Thêm từ còn thiếu (cần Quản lý kênh) |
| `/noitu xoatu` | Xoá từ đã thêm bằng `themtu` (cần Quản lý kênh) |
| `/noitu dsthem` | Xem các từ server đã thêm |
| `/noitu tu` | Xem từ hiện tại |
| `/noitu bxh` | Bảng xếp hạng |

⚠️ nghĩa là chưa tra được từ vì nguồn online đang lỗi, hãy gửi lại sau.

## Bầu cua tôm cá và xu

Mỗi người có một ví xu riêng ở mỗi server, lần đầu được phát **10.000 xu**. Nối từ đúng được **+100 xu**, thắng ván nối từ được thêm **+2.000 xu**. Xu chỉ để chơi trong bot, không mua bán hay đổi ra tiền thật.

| Lệnh | Tác dụng |
|---|---|
| `/baucua` | Mở ván bầu cua 30 giây trong kênh. Bấm nút con vật, nhập số xu (100 đến 250.000, gõ được `1000`, `1.000` hoặc `1k`) |
| `/vi` | Xem số xu của mình và hạn mức cho/nhận còn lại hôm nay |
| `/bxhxu` | Top 10 nhiều xu nhất server |
| `/choxu` | Cho người khác xu, ví dụ `/choxu nguoi:@ban so:5k` |

Hết giờ bot xóc dĩa vài giây rồi lật lần lượt từng con, con cuối kèm tổng kết thắng thua. Mỗi con trúng trả 1 lần tiền cược kèm hoàn lại tiền gốc (cược 1.000 vào cua, ra 2 cua thì nhận 3.000); không trúng thì mất tiền cược. Bot tắt giữa ván thì chạy lại sẽ lắc và trả thưởng tiếp, không mất xu.

Mỗi ngày mỗi người **cho tối đa 100.000 xu** và **nhận tối đa 100.000 xu** (tính lại lúc 0 giờ giờ Việt Nam), để không gom xu từ acc phụ về một acc. Mỗi lần cho ít nhất 100 xu, không mất phí.

Hình con vật vẽ bằng `python scripts/build-animals.py` (cần Pillow), bot tự tải lên làm emoji của ứng dụng.

## Chạy 24/7

Trên máy quản trị, quy trình triển khai Oracle nằm trong `noitu-deploy.md` tại thư mục do `git rev-parse --git-common-dir` trả về.

Bot chỉ chấm khi đang chạy. Có thể để trên VPS bằng Docker:

```
docker build -t noitu .
docker run -d --name noitu --restart unless-stopped --env-file .env -v noitu-data:/app/storage noitu
```

Mỗi token chỉ nên chạy một bản bot cùng lúc.

## Nguồn từ điển

- `data/vi.txt`: lọc từ [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) (GPL-3.0), gộp từ Hồ Ngọc Đức, tudientv và Wiktionary. Tạo lại bằng `npm run build-dict`.
- Tiếng Anh: [an-array-of-english-words](https://www.npmjs.com/package/an-array-of-english-words) (MIT). Bot lọc các mục chỉ có nghĩa là họ theo `data/en-surnames.txt` (bản trích Kaikki ngày 30/10/2026 từ Wiktionary ngày 01/10/2026). Để tạo lại danh sách, tải bản [English JSONL nén gzip](https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz) rồi chạy `node scripts/build-en-surnames.mjs <tệp.jsonl.gz>`.
- Tra online khi thiếu từ: Wiktionary (Việt, Anh), dictionaryapi.dev. Chỉ từ đang cần tra được gửi đi, không kèm thông tin người chơi.
