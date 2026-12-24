/**
 * Wrapper agar menjalankan `node database/migrate.js` dari root proyek tetap bekerja
 * dengan menggunakan dependensi `mysql2` & `dotenv` yang terpasang di `backend/`.
 */
import '../backend/src/scripts/migrate.js';
