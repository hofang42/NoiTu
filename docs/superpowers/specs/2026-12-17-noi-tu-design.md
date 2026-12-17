# Bot Discord nối từ – thiết kế

**Mục đích:** chơi nối từ lai rai trong server, kiểu Neko: bot chỉ thả ✅/❌, không giới hạn thời gian.

## Luật
- Mỗi kênh một ngôn ngữ (vi hoặc en).
- vi: đúng 2 tiếng, tiếng đầu = tiếng cuối từ trước (đúng dấu; `hoà` = `hòa`).
- en: 1 từ ≥ 2 chữ cái, chữ đầu = chữ cuối từ trước.
- ❌: nối sai, không có trong từ điển, đã dùng trong 50 lượt gần đây, một người đi hai lượt liền. Không mất lượt.
- ⚠️: từ không có sẵn và mọi nguồn online đều lỗi; thử lại sau.
- Hết từ nối được (theo các từ bot đã biết): người vừa đi thắng, bot ra từ mới.
- Bỏ qua tin không đúng dạng (số tiếng khác, link, ảnh, bot khác).

## Từ điển
1. Có sẵn: vi = undertheseanlp/dictionary (gộp Hồ Ngọc Đức, tudientv, Wiktionary; bỏ tên riêng); en = an-array-of-english-words.
2. Từ server tự thêm (`/noitu themtu`).
3. Online: vi = vi.wiktionary, en.wiktionary; en = dictionaryapi.dev, en.wiktionary. Từ có thì nhớ mãi, từ không có thì nhớ 7 ngày, lỗi thì không nhớ.

## Lệnh
`/noitu themtu|xoatu` (cần Quản lý kênh), `/noitu batdau|dung|tu|bxh|dsthem` (ai cũng dùng được). Mỗi từ đúng 1 điểm, tính theo server và ngôn ngữ.

## Cách làm đã cân nhắc
- Chỉ từ điển có sẵn: nhanh nhưng thiếu từ (ví dụ "con mèo").
- Chỉ tra online: đa dạng nhưng chậm và bị giới hạn lượt gọi.
- **Chọn:** có sẵn trước, online sau, theo yêu cầu lấy từ nhiều nguồn của người dùng.

Node.js ≥ 24, discord.js 14, SQLite có sẵn trong Node. Chạy trên máy cá nhân hoặc Docker.
