/**
 * Daftar ID pesan yang dikirim oleh gateway sendiri.
 *
 * WhatsApp mengirim ulang (echo) pesan yang dikirim perangkat sebagai event
 * `fromMe`. Echo tersebut tidak boleh tercatat sebagai pesan masuk. Karena
 * event echo bisa tiba sebelum proses kirim selesai menyimpan ID-nya, ID
 * disimpan singkat di memori (beberapa ribu terakhir) untuk dicocokkan.
 */
const outgoingIds = new Set();

export function noteOutgoingId(id) {
  if (!id) return;
  outgoingIds.add(String(id));
  if (outgoingIds.size > 3000) {
    // Buang yang paling lama agar memori tetap kecil.
    let drop = outgoingIds.size - 2500;
    for (const key of outgoingIds) {
      outgoingIds.delete(key);
      if (--drop <= 0) break;
    }
  }
}

export function isOutgoingId(id) {
  if (!id) return false;
  return outgoingIds.has(String(id));
}
