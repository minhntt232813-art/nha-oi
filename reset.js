// Xoá toàn bộ dữ liệu và ảnh đã tải lên. Lần chạy sau sẽ nạp lại dữ liệu mẫu.
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

rmSync(fileURLToPath(new URL('./data', import.meta.url)), { recursive: true, force: true });
console.log('Đã xoá dữ liệu. Chạy "npm start" để nạp lại dữ liệu mẫu.');
