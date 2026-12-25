# Câu cá, săn thú và các trò của HermesBet: bot lớn làm thế nào, và mình đổi gì

Ngày 25/12/2026. Nguồn: 4 lượt research, mã nguồn OwO, và một mô phỏng Ma Sói tự viết.

## TL;DR
- Bản đầu nông vì **mỗi lần chơi đều giống nhau** và **hết mục tiêu** sau khi nâng 5 cần.
- Virtual Fisher giữ người chơi bằng vùng mở theo cấp, mồi có được có mất, rương và bùa.
- OwO giữ người chơi bằng hộp quà giới hạn mỗi ngày, ngọc tăng số thú, đội 3 con tự đấu, và bẫy tự săn.
- Karuta cho người bấm gần như cùng lúc cơ hội như nhau, không chỉ thưởng người có mạng nhanh.
- Ma Sói bản đầu lệch về phe sói ở bàn đông, đã chỉnh theo mô phỏng.

## Vòng lặp chung của các bot lớn
Hành động ngắn (15 đến 60 giây) → phần thưởng bất ngờ → tài nguyên để nâng cấp → mở nội dung mới → mục tiêu ngày kéo quay lại.

## Số liệu tham khảo
| Bot | Cơ chế | Số liệu | Độ tin cậy |
|---|---|---|---|
| OwO | Săn | 15 giây/lần; common 58,85%, uncommon 30%, rare 10%, epic 1%, mythical 0,1% | Cao, đã đối chiếu mã nguồn |
| OwO | Hộp quà | 5% mỗi lần săn, hộp đầu ngày chắc chắn, tối đa 3/ngày | Cao (mã nguồn) |
| OwO | Điểm danh | 500–699 + 25 × chuỗi, tối đa 5.000 | Cao, đã đối chiếu mã nguồn |
| OwO | Đấu | Đội 3 con, tự đánh, thưởng ở mốc chuỗi 10/50/100 | Cao (mã nguồn) |
| Virtual Fisher | Vùng | 7 vùng, mở ở cấp 1 đến 2.500 | Trung bình (wiki) |
| Virtual Fisher | Mồi | Ví dụ giun: +3 cá, −10% kinh nghiệm | Trung bình (wiki) |
| Dank Memer | Câu cá | Bấm mũi tên đưa cần tới bóng cá, tránh mìn | Cao (trang chính thức) |
| Pokétwo | Xuất hiện | Khoảng 24 tin nhắn; mỗi người cách nhau 1,5 giây mới tính | Cao (docs) |
| Karuta | Tranh nhặt | Trong 1 giây có nhiều người thì chọn ngẫu nhiên | Cao (trang bot) |
| Lykos | Bỏ phiếu | Quá bán thì treo ngay, hoà thì không ai chết | Cao (mã nguồn) |

## Đã đổi gì
| Trò | Trước | Sau | Học từ |
|---|---|---|---|
| Câu cá | 1 lệnh, 15 loài | 5 vùng, 38 loài, 4 loại mồi, cấp, rương, 3 bùa, cá lớn bấm nút, sổ cá, kỷ lục cân nặng | Virtual Fisher, Dank Memer |
| Săn thú | 1 con/60 giây, 18 loài | 30 giây, 26 loài, hộp và ngọc, đội 3 con, đấu theo chuỗi, tinh hoa, bẫy tự động | OwO |
| Thú hoang | Ai bấm trước thì được | Chờ 1,5 giây rồi chọn ngẫu nhiên, bắt xong nghỉ 5 phút, spam không tính | Karuta, Pokétwo |
| Điểm danh | Lỡ một ngày là mất chuỗi | Thẻ giữ chuỗi, hết thẻ thì còn một nửa; thêm nhiệm vụ ngày | Duolingo, Dank Memer, OwO |
| Vua Tiếng Việt | 300 xu cố định, từng câu | 300 giảm dần còn 120, trận tới 10 câu khó dần có bảng điểm | Kahoot, chương trình truyền hình |
| Ma Sói | 3 sói từ 9 người, 4 sói từ 12 | 2 sói cho 6–11 người, 3 sói từ 12; Thợ Săn; quá bán thì treo; loại người treo máy | Lykos, mô phỏng |

## Mô phỏng Ma Sói
4.000 ván mỗi cấu hình, sai số khoảng ±1,6 điểm %. Tỉ lệ phe sói thắng khi làng đoán mò / đoán khá hơn một chút (có Thợ Săn từ 8 người):

| Số người | Luật cũ | Luật mới |
|---|---|---|
| 5 | 1 sói: 57% / 45% | giữ nguyên |
| 6 | 2 sói: 61% / 52% | giữ nguyên |
| 8 | 2 sói, không Thợ Săn: 58% / 45% | 53% / 40% |
| 9 | 3 sói, không Thợ Săn: 78% / 64% | 2 sói: 52% / 39% |
| 12 | 4 sói, không Thợ Săn: 90% / 75% | 3 sói: 70% / 52% |
| 15 | 4 sói, không Thợ Săn: 87% / 68% | 3 sói: 67% / 45% |

Mô hình đơn giản: Tiên Tri lộ diện khi soi ra sói, sói không giả vai. Người thật chơi khác, nên xem đây là điểm khởi đầu.

## Cân bằng xu (tính theo bảng tỉ lệ)
Mỗi lần câu 30 giây: người mới khoảng 130 xu, cần sắt cấp 12 khoảng 380, cần bạc cấp 20 khoảng 900, tối đa khoảng 1.500 khi có cần vàng và mọi bùa cấp 10. Đi săn khoảng 120 xu/lần nếu bán hết thú trùng.

## Chưa làm, và vì sao
- **Captcha chống auto:** OwO, EPIC RPG và Virtual Fisher đều có. Server nhỏ chưa cần, thêm khi thấy có người dùng macro.
- **Vũ khí, prestige, chợ mua bán:** quá nặng cho server nhỏ lúc này.
- **Kênh chat riêng cho sói và người chết:** cần bot có quyền tạo kênh.

## Chỗ chưa chắc
- Các trang Fandom chặn đọc trực tiếp, nên số liệu EPIC RPG và một phần OwO/Virtual Fisher chỉ lấy từ đoạn trích tìm kiếm.
- Không tìm được khảo sát đáng tin về việc người chơi thích hay chê gì.
- Giá và tỉ lệ của HermesBet là mình tự đặt theo quy mô xu của bot, cần chỉnh sau khi có người chơi thật.

## Nguồn
- OwO: [mã nguồn](https://github.com/ChristopherBThai/Discord-OwO-Bot)
- Virtual Fisher: [lệnh](https://virtualfisher.com/commands), [mồi](https://virtualfisher.miraheze.org/wiki/Baits), [vùng](https://virtualfisher.miraheze.org/wiki/Biomes), [bùa](https://virtualfisher.miraheze.org/wiki/Charms)
- Dank Memer: [hướng dẫn câu cá](https://dankmemer.lol/tutorials/complete-fishing-tutorial)
- Pokétwo: [spawn](https://docs.poketwo.net/basics/spawning-and-catching)
- Karuta: [trang bot](https://top.gg/bot/646937666251915264)
- Ma Sói: [Lykos](https://github.com/lykoss/lykos), [arXiv 2408.17177](https://arxiv.org/abs/2408.17177)
- Kahoot: [cách tính điểm](https://support.kahoot.com/hc/articles/115002303908); Duolingo: [streak](https://blog.duolingo.com/how-duolingo-streak-builds-habit)
