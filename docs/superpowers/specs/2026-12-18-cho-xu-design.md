# Cho xu (thiết kế ngắn)

**Mục đích:** người chơi cho nhau xu trong cùng server, có hạn mức ngày để không gom xu từ acc phụ về acc chính.

**Đã chốt với chủ bot:**
- Lệnh `/choxu nguoi:@ai_đó so:5000`; số xu đọc như lúc cược (`5000`, `5.000`, `5k`).
- Mỗi người mỗi ngày **cho tối đa 100.000** và **nhận tối đa 100.000** xu. Tính lại lúc 0 giờ giờ Việt Nam (UTC+7).
- Không thu phí. Tối thiểu 100 xu mỗi lần.
- Thành công: tin công khai "@A đã cho @B **5.000** 🪙", không ping ai.
- Bị từ chối (cho chính mình, cho bot, dưới 100, không đủ xu, vượt hạn mức cho, người nhận vượt hạn mức nhận): chỉ người gõ thấy lý do, kèm số còn cho/nhận được.
- `/vi` hiện thêm hạn mức còn lại trong ngày.

**Cách làm:** bảng sổ `gifts(guild_id, from_id, to_id, amount, day, at)`; hạn mức là tổng theo `day`. Kiểm tra, trừ, cộng và ghi sổ trong một transaction.

**Cách khác đã cân nhắc:** lưu bộ đếm theo ngày trong bảng ví (gọn hơn nhưng mất lịch sử ai cho ai); chỉ giới hạn người cho (không chặn được gom xu từ nhiều acc phụ).
