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

4. Trong Discord: `/noitu start` ở kênh muốn chơi (một kênh cho tiếng Việt, một kênh cho tiếng Anh).

## Lệnh

| Lệnh | Tác dụng |
|---|---|
| `/noitu start` | Mở ván, chọn ngôn ngữ |
| `/noitu stop` | Dừng ván |
| `/noitu add` | Thêm từ còn thiếu (cần Quản lý kênh) |
| `/noitu remove` | Xoá từ đã thêm bằng `/noitu add` (cần Quản lý kênh) |
| `/noitu list` | Xem các từ server đã thêm |
| `/noitu word` | Xem từ hiện tại |
| `/noitu top` | Bảng xếp hạng |

⚠️ nghĩa là chưa tra được từ vì nguồn online đang lỗi, hãy gửi lại sau.

## Lệnh gõ nhanh `hb`

Gõ `hbhelp`, `/help` hoặc nhắc tên bot để xem lệnh ngay trong Discord, chọn nhóm trong menu để xem kỹ. Nút dưới kết quả câu cá, săn thú chạy lệnh cho người bấm. Có thể viết liền như `hbdaily` hoặc viết cách như `hb daily`.

| Lệnh | Tác dụng |
|---|---|
| `hbdaily` | Điểm danh nhận xu và hộp quà, làm mới lúc 0 giờ Việt Nam, thưởng tăng đến ngày thứ bảy. Đủ 7 ngày liền được 1 thẻ giữ chuỗi (tối đa 2). Vắng mà hết thẻ thì chuỗi còn một nửa |
| `hbquest` | Ba nhiệm vụ trong ngày, giống nhau cho cả server. Gõ lại để nhận thưởng |
| `hbcash`, `hbtop`, `hbtop zoo`, `hbgive @bạn 5k` | Xem ví, bảng xếp hạng xu, bảng xếp hạng sưu tập thú và cho xu |
| `hbvtv`, `hbvtv 5`, `hbvtv stop` | Vua Tiếng Việt: một câu, hoặc trận tối đa 10 câu khó dần có bảng điểm. Giải càng sớm càng nhiều xu. Lộ đáp án thì có nút ❓ xem nghĩa |
| `hbfish` | Quăng câu, chờ 30 giây. Có thể gặp rương báu (xu, mồi, bùa) hoặc cá lớn phải bấm đúng ô hai lần |
| `hbgo`, `hbshop`, `hbbait`, `hbrod up` | Đổi vùng câu (mở theo cấp), mua mồi, móc mồi, nâng cần |
| `hbinv`, `hbsell`, `hbdex`, `hbrecord` | Túi cá, bán cá, sổ cá và cá nặng nhất server |
| `hbhunt`, `hbopen`, `hbzoo` | Đi săn, mở hộp quà lấy ngọc, xem bộ sưu tập |
| `hbteam chicken duck rabbit`, `hbbattle`, `hbbattle @bạn` | Chọn đội 3 con, đấu nhận xu theo chuỗi thắng, đấu giao hữu |
| `hbsell zoo`, `hbsac` | Bán thú trùng, đổi thú trùng lấy tinh hoa |
| `hbauto`, `hbauto 2h`, `hbauto up speed`, `hbauto notify off` | Robot săn thú: trả xu, chọn số giờ rồi robot tự đi săn, bot nhắc khi về. Nâng tốc độ, thời gian, giá và kinh nghiệm bằng tinh hoa. Thay cho bẫy (`hbtrap`), cấp bẫy cũ được giữ lại |
| `hbzoo on`, `hbzoo off` | Bật hoặc tắt thú tự xuất hiện trong kênh. Cần quyền Quản lý kênh |
| `hblang en`, `hblang me en` | Đổi ngôn ngữ của server (cần quyền Quản lý server) hoặc chỉ cho mình bạn. Có `vi` và `en`, `hblang me auto` để theo server |
| `hbbc`, `hbtx` | Mở bầu cua, mở tài xỉu |
| `hbauction`, `hbauction big`, `hbauction huge` | Đấu giá kho cũ: thấy 2 món, đoán 3 món trùm kín, ai trả cao nhất lấy cả kho |
| `hbballoon`, `hbballoon 1k` | Thổi bóng bay 2–10 người, mỗi người góp 100 đến 5.000 xu (mặc định 500), ai làm nổ thì mất tiền |
| `hbrace` | Đua vịt 30 giây đặt cược, trả từ 3,1 đến 18,5 lần tiền cược |
| `hbwordle` | Cả kênh cùng đoán một từ trên một bảng chung. Tiếng Việt 7 lượt; tiếng Anh 5 hoặc 6 chữ cái 6 lượt, 7 chữ cái 7 lượt. `hbwordle en` hoặc `hbwordle vi` để chọn tiếng, không ghi thì theo ngôn ngữ của server. `hbwordle en 7` để chọn số chữ cái, không ghi thì ngẫu nhiên từ 5 đến 7. `hbwordle stop` để dừng |
| `/wordle` hoặc `hbwordle daily` | Đoán từ của ngày kiểu Wordle, 6 lượt, chỉ người chơi thấy bảng. Xong thì bot khoe ô màu ra kênh, không lộ đáp án |
| `hbtrivia`, `hbtrivia emoji 10`, `hbtrivia stop` | Đố vui trắc nghiệm, mặc định 5 câu, tối đa 15. Loại: `general`, `emoji`, `proverb` |
| `hbwerewolf`, `hbwerewolf stop` | Mở phòng Ma Sói cho 5–15 người hoặc dừng ván nếu là chủ phòng hay quản lý kênh |

Tên lệnh và mã món (`river`, `worm`, `chicken`…) đều là tiếng Anh, trừ tên trò (`hbvtv`, `hbbc`, `hbtx`, `/noitu`, `/baucua`, `/taixiu`); câu trả lời vẫn theo ngôn ngữ đã chọn. Tên tiếng Việt cũ như `hbcau`, `hbsan`, `hbdoi ga vit tho` vẫn gõ được. Tin chung cho cả kênh (Ma Sói, Vua Tiếng Việt, bầu cua, tài xỉu, thú hoang) theo ngôn ngữ của server. Luật và lời nhắc của nối từ theo ngôn ngữ của ván. Bản dịch nằm ở `src/en.js`, thiếu câu nào thì `npm test` báo câu đó.

Bảng chung: ai cũng đoán được, một người muốn đoán hai lượt liền phải chờ 15 giây. Người đoán ra được 400 xu, người góp lượt được 100 xu, mỗi ngày tính thưởng 10 ván. Ván lưu trong database nên khởi động lại vẫn chơi tiếp.

Xong ván thì có nút ❓ xem nghĩa của đáp án (cả Wordle và Vua Tiếng Việt): người đầu tiên bấm thì cả kênh cùng thấy, bấm lại thì chỉ người bấm thấy. Từ của ngày luôn riêng tư. Nghĩa lấy từ Wiktionary và DictionaryAPI như ❓ của nối từ.

Từ của ngày đổi lúc 0 giờ giờ Việt Nam, mỗi server một từ, danh sách ở `data/wordle-vi.txt` và `data/wordle-en.txt`. Từ tiếng Anh 6 và 7 chữ cái chỉ có ở bảng chung, nằm ở `data/wordle-en-long.txt`. Tiếng Việt đoán theo chữ cái không dấu của từ 2 tiếng. Thứ tự từ trộn với chuỗi bí mật trong database nên đọc code không đoán trước được. Đoán càng ít lượt càng nhiều xu, thắng nhiều ngày liền có thêm.

Câu đố vui bằng tiếng Việt, nằm ở `data/trivia.txt`: mỗi dòng gồm loại, câu hỏi, đáp án đúng rồi ba đáp án sai, cách nhau bằng dấu gạch đứng. Mỗi người được trả xu tối đa 30 câu đúng mỗi ngày.

Mọi con số (tỉ lệ, giá, thời gian chờ, cấp) của câu cá và săn thú nằm trong `src/loot.js`.

Ma Sói có 1 sói ở bàn 5 người, 2 sói từ 6 đến 11 người, 3 sói từ 12 người; Phù Thủy có từ 6 người, Thợ Săn từ 8 người. Ai quá nửa số phiếu thì bị treo ngay, ai treo máy hai vòng liền thì bị loại.

Ma Sói hiện vai và hành động ban đêm riêng cho từng người qua nút bấm. Vua Tiếng Việt và Ma Sói dùng kênh riêng nếu kênh hiện tại đang có ván nối từ. Hai trò này và đố vui lưu ván đang chơi trong bộ nhớ, nên ván kết thúc khi bot khởi động lại.

## Bầu cua, tài xỉu và xu

Mỗi người có một ví xu riêng ở mỗi server, lần đầu được phát **10.000 xu**. Nối từ đúng được **+100 xu**, thắng ván nối từ được thêm **+2.000 xu**. Xu chỉ để chơi trong bot, không mua bán hay đổi ra tiền thật.

| Lệnh | Tác dụng |
|---|---|
| `/baucua` | Mở ván bầu cua 30 giây trong kênh. Bấm nút con vật, nhập số xu (100 đến 250.000, gõ được `1000`, `1.000` hoặc `1k`) |
| `/taixiu` | Mở ván tài xỉu 45 giây trong kênh, đặt cược giống bầu cua |
| `/cash` | Xem số xu của mình và hạn mức cho/nhận còn lại hôm nay |
| `/top` | Top 10 nhiều xu nhất server |
| `/give` | Cho người khác xu, ví dụ `/give user:@ban amount:5k` |

Hết giờ bot xóc dĩa vài giây rồi lật lần lượt từng con, con cuối kèm tổng kết thắng thua. Mỗi con trúng trả 1 lần tiền cược kèm hoàn lại tiền gốc (cược 1.000 vào cua, ra 2 cua thì nhận 3.000); không trúng thì mất tiền cược. Bot tắt giữa ván thì chạy lại sẽ lắc và trả thưởng tiếp, không mất xu.

Tài xỉu tính tổng 3 viên xúc xắc. Tài (11–18), Xỉu (3–10), Chẵn, Lẻ ăn 1 lần tiền cược. Cược đúng tổng thì tổng càng hiếm ăn càng nhiều, từ 6 lần (10 và 11) đến 180 lần (3 và 18); bảng tỉ lệ nằm ở `TOTAL_ODDS` trong `src/economy.js` và luôn thấp hơn mức hoà vốn. Một kênh có thể mở bầu cua và tài xỉu cùng lúc.

Mỗi ngày mỗi người **cho tối đa 100.000 xu** và **nhận tối đa 100.000 xu** (tính lại lúc 0 giờ giờ Việt Nam), để không gom xu từ acc phụ về một acc. Mỗi lần cho ít nhất 100 xu, không mất phí.

### Đua vịt, thổi bóng bay, đấu giá kho cũ

Đua vịt dùng chung cách đặt cược với bầu cua. Cơ hội thắng và mức trả của từng con nằm ở `DUCKS` trong `src/race.js`, về lâu dài người chơi lỗ khoảng 6 đến 7,5%.

Thổi bóng bay: bóng nổ ở một hơi bí mật, tới lượt thì chọn thổi 1 hơi hoặc 3 hơi, để quá 12 giây thì tự thổi 1 hơi. Người làm nổ mất tiền góp; người khác lấy lại tiền góp và chia 95% phần đó theo số hơi đã thổi. Mỗi người góp tổng cộng tối đa 40.000 xu mỗi ngày, để dù cố tình thua thì cũng không chuyển được nhiều xu cho người khác.

Đấu giá kho cũ: giá khởi điểm bằng giá các món nhìn thấy cộng 108% giá trung bình của các món trùm kín. Trả giá thì bot giữ xu, bị vượt thì được trả lại ngay. Soi đèn trả phí để xem riêng từng món trùm kín. Kho lớn nhân mọi giá lên 5 lần, kho khổng lồ 25 lần. Bảng đồ nằm ở `GOODS` trong `src/auction.js`; `npm test` kiểm tra rằng soi đèn khéo đến đâu cũng không lời chắc.

Bot tắt giữa ván thổi bóng bay hoặc đấu giá thì lần chạy sau trả lại mọi khoản đang giữ (bảng `pots`). Đua vịt thì chạy tiếp như bầu cua.

Hình con vật vẽ bằng `python scripts/build-animals.py`, hình xúc xắc bằng `python scripts/build-dice.py` (cần Pillow), bot tự tải lên làm emoji của ứng dụng.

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
- `src/countdown.js`: đổi mốc giờ `<t:…:R>` sắp tới thành số giây và tự sửa tin mỗi 2 giây (5 giây cuối thì từng giây), vì Discord trên điện thoại không tự đếm.
- `data/meanings-vi.txt`: nghĩa viết tay cho đáp án Wordle mà Wiktionary tiếng Việt chưa có. Thêm từ mới theo dạng `từ = nghĩa`.
- `data/vi-extra.txt`: khoảng 8.000 từ mà `data/vi.txt` thiếu, như "tuôn trào", "sân trường". Lấy từ danh sách từ của [coccoc-tokenizer](https://github.com/coccoc/coccoc-tokenizer) (LGPL-3.0) và các mục tiếng Việt của Wiktionary (CC BY-SA, qua [Kaikki](https://kaikki.org/dictionary/Vietnamese/)). Tên riêng được lọc theo cách viết hoa trong tên bài Wikipedia tiếng Việt. Chỉ dùng để chấm từ, không dùng làm từ mở đầu hay câu đố. Tạo lại bằng `node scripts/build-vi-extra.mjs`.
- Tiếng Anh: [an-array-of-english-words](https://www.npmjs.com/package/an-array-of-english-words) (MIT). Bot lọc các mục chỉ có nghĩa là họ theo `data/en-surnames.txt` (bản trích Kaikki ngày 30/10/2026 từ Wiktionary ngày 01/10/2026). Để tạo lại danh sách, tải bản [English JSONL nén gzip](https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz) rồi chạy `node scripts/build-en-surnames.mjs <tệp.jsonl.gz>`.
- Tra online khi thiếu từ (nối từ và Wordle): Wiktionary (Việt, Anh), dictionaryapi.dev. Chỉ từ đang cần tra được gửi đi, không kèm thông tin người chơi.

## Terms and privacy

[Terms of Service](TERMS.md) · [Privacy Policy](PRIVACY.md)
