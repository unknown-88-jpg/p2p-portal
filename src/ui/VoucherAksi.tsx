'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from './kit';

type Mode = 'voucher' | 'invoice' | 'keduanya';
/**
 * Tombol cetak (paritas Print_Form lama: voucher / invoice / voucher + invoice). Invoice gambar dimuat sebagai blob lewat proxy ber-otorisasi
 * dan dicetak di halaman yang sama. PDF tidak bisa disematkan (CSP object-src 'none') -> dibuka di tab baru.
 */
export function VoucherAksi({ id, punyaLampiran, children }: { id: string; punyaLampiran: boolean; children?: ReactNode }) {
  const [gambar, setGambar] = useState<string | null>(null);
  const [jenis, setJenis] = useState<'gambar' | 'pdf' | 'tidak' | 'gagal' | 'muat'>(punyaLampiran ? 'muat' : 'tidak');
  const url = `/api/pengajuan/${encodeURIComponent(id)}/lampiran`;

  useEffect(() => {
    if (!punyaLampiran) return;
    let u: string | null = null; let batal = false;
    fetch(url, { credentials: 'same-origin' }).then(async (r) => {
      if (!r.ok) { if (!batal) setJenis('gagal'); return; }
      const t = r.headers.get('content-type') ?? '';
      if (t.startsWith('image/')) { u = URL.createObjectURL(await r.blob()); if (!batal) { setGambar(u); setJenis('gambar'); } }
      else if (!batal) setJenis(t === 'application/pdf' ? 'pdf' : 'gagal');
    }).catch(() => { if (!batal) setJenis('gagal'); });
    return () => { batal = true; if (u) URL.revokeObjectURL(u); };
  }, [url, punyaLampiran]);

  const cetak = (m: Mode) => {
    document.body.dataset.cetak = m;
    const bersih = () => { delete document.body.dataset.cetak; window.removeEventListener('afterprint', bersih); };
    window.addEventListener('afterprint', bersih);
    window.print();
  };
  // ?unduh=1 (tombol "Download voucher" di Antrean Finance): langsung buka dialog cetak voucher sekali, lalu bersihkan parameter agar reload tidak mencetak ulang.
  const sudahOtomatis = useRef(false);
  useEffect(() => {
    if (sudahOtomatis.current || new URLSearchParams(window.location.search).get('unduh') !== '1') return;
    sudahOtomatis.current = true;
    try { window.history.replaceState(null, '', window.location.pathname); } catch { /* abaikan */ }
    const t = window.setTimeout(() => cetak('voucher'), 300);
    return () => window.clearTimeout(t);
  }, []);
  const [popup, setPopup] = useState(false);
  const bisaInv = jenis === 'gambar';
  return (
    <>
      <div className="vc-aksi no-print">
        <button className="btn btn-primary" onClick={() => cetak('voucher')}>Cetak voucher</button>
        <button className="btn btn-secondary" disabled={!bisaInv} onClick={() => setPopup(true)}>Lihat invoice</button>
        <button className="btn btn-secondary" disabled={!bisaInv} onClick={() => cetak('invoice')}>Cetak invoice</button>
        <button className="btn btn-secondary" disabled={!bisaInv} onClick={() => cetak('keduanya')}>Voucher + invoice</button>
        {jenis === 'pdf' && <a className="btn btn-secondary" href={url} target="_blank" rel="noopener noreferrer">Buka invoice PDF</a>}
        <a className="link" href={`/pengajuan/${encodeURIComponent(id)}`}>← Kembali</a>
      </div>
      <p className="muted no-print">{jenis === 'muat' ? 'Memuat invoice…' : jenis === 'tidak' ? 'Dokumen ini tidak punya lampiran invoice.' : jenis === 'gagal' ? 'Invoice tidak dapat dimuat.' : jenis === 'pdf' ? 'Invoice berupa PDF: buka di tab baru, cetak dari sana.' : ''}</p>
      {children}
      {gambar && <section className="vc-invoice"><img src={gambar} alt={`Invoice ${id}`} /></section>}
      <Dialog buka={popup && !!gambar} onTutup={() => setPopup(false)} judul={`Invoice ${id}`} lebar>
        <div className="lampiran-isi" tabIndex={0} role="region" aria-label="Pratinjau invoice">{gambar && <img src={gambar} alt={`Invoice ${id}`} />}</div>
        <div className="dlg-aksi"><button type="button" className="btn btn-primary" onClick={() => setPopup(false)}>Tutup</button></div>
      </Dialog>
    </>
  );
}
