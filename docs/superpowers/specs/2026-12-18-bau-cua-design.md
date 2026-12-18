# Bầu cua tôm cá và ví xu – thiết kế

**Mục đích:** thêm một trò vui trong server, giống bầu cua của Neko, để mọi người có thêm lý do chơi nối từ: nối từ kiếm xu, đem xu đi cược bầu cua.

**Không làm:** mua bán xu, đổi xu ra tiền thật, chuyển xu giữa người chơi. Xu chỉ là tiền ảo trong trò chơi.

## Ví xu
- Mỗi người một ví riêng ở mỗi server. Lần đầu ví được dùng thì được phát **10.000 xu**.
- Nối từ đúng (cả tiếng Việt và tiếng Anh) **+100 xu**; thắng ván nối từ **+2.000 xu** (cộng thêm vào 100 của từ đó).
- Không giới hạn số xu kiếm mỗi ngày (người dùng chọn).
- Điểm nối từ (`/noitu bxh`) giữ nguyên, tách hẳn khỏi xu.
- `/vi`: xem số xu của mình (chỉ mình thấy). `/bxhxu`: top 10 giàu nhất server.

## Bầu cua
- `/baucua` mở một ván trong kênh. Mỗi kênh chỉ một ván cùng lúc; mở khi đang có ván thì bot nhắc. Chơi được ở mọi kênh, không ảnh hưởng ván nối từ.
- Bot đăng bảng (embed) kèm 6 nút: Nai, Bầu, Gà, Cá, Cua, Tôm, và giờ kết thúc dạng đếm ngược của Discord. Ván kéo dài **30 giây**.
- Bấm nút → hiện ô nhập số xu. Hợp lệ: số nguyên từ **100** đến **250.000**, không quá số xu đang có. Xu bị trừ ngay. Một người cược được nhiều con, cược thêm vào cùng một con thì cộng dồn (tổng mỗi con tối đa 250.000).
- Hết giờ: khoá nút, lắc 3 con ngẫu nhiên (đều nhau, `crypto.randomInt`).
- Trả thưởng: con cược xuất hiện k lần (k ≥ 1) thì nhận lại tiền gốc + k × tiền cược; không xuất hiện thì mất tiền cược.
- Kết quả: tin nhắn có 3 con vật và bảng tổng kết từng người: cược gì, bao nhiêu, thắng/thua bao nhiêu. Không ai cược thì báo ván không có ai chơi.
- Bot khởi động lại giữa ván: ván và tiền cược đã lưu trong database, bot lắc và trả thưởng ngay khi chạy lại (hoặc khi tới giờ, nếu chưa tới).

## Hình
- 6 con vật vẽ bằng script, dạng emoji động của ứng dụng (giống icon tick/X), dùng trên nút và trong kết quả. Không tải được thì dùng emoji thường (🦌 🍐 🐓 🐟 🦀 🦐).

## Cách làm đã cân nhắc
- **Chọn:** gắn vào chính bot Nối Từ, dùng chung database. Cộng xu phải xảy ra đúng lúc chấm từ, nên tiền và nối từ cần ở một chỗ.
- Bot riêng cho bầu cua: phải mời thêm bot và đồng bộ số dư giữa hai bot, phức tạp hơn mà không được gì.

## Để người làm tự quyết
- Câu chữ của embed và tổng kết, màu sắc, bố cục nút (3 nút mỗi hàng như ảnh Neko).
