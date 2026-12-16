'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { KunciTahap, RingkasTahap } from '@/domain/finance';
import { rupiah } from '@/domain/pengajuan-form';
import { api, errMessage } from './api';
import { Pesan, Skeleton, StatusPill, Toast } from './kit';
import { IkonKlip, IkonUnduh } from './icons';
import { LampiranPopup } from './LampiranPopup';
import { FormVerifikasiPajak } from './FormVerifikasiPajak';
import { FormPersetujuanFinance, type Peran } from './FormPersetujuanFinance';
import { FormJurnal } from './FormJurnal';
import { FormBayar } from './FormBayar';

interface Item {
  id: string; tahap: KunciTahap; status: string; tanggal: string; brand: string; departement: string; tipe: string; pic: string;
  vendorNama: string; noInvoice: string; poNumber: string; description: string; dueDate: string; jatuhTempoLewat: boolean;
  statusPPN: string; dpp: number; ppnAmount: number; jenisPPh: string; pphAmount: number; nominal: number; totalPaid: number; sisa: number;
  perluCFO: boolean; perluCOO: boolean; punyaLampiran: boolean; umurHari: number | null; ajuanSendiri: boolean;
  etag: string; invoiceAmount: number; diskon: number; biayaLainnya: number; punyaNPWP: boolean; jenisPembayaran: string;
  persetujuan?: { finMgr: string | null; coo: string | null; cfo: string | null; finMgrSaya: boolean; cooSaya: boolean; wa?: { target: 'finmgr' | 'cfo'; terkirim: boolean } | null };
  blokirBayar?: string | null; tugasRangkap?: string[];
}
interface Data { tahap: RingkasTahap[]; items: Item[]; basi: boolean; peran: Peran }
type Urut = 'terbaru' | 'umur' | 'jatuh-tempo' | 'nominal';

const Info = ({ l, v }: { l: string; v: string }) => (v ? <div><dt>{l}</dt><dd>{v}</dd></div> : null);
const umurTeks = (h: number | null): string => (h === null ? '' : h === 0 ? 'hari ini' : `${h} hari`);
const angka = (i: Item): number => (i.tahap === 'bayar' ? i.sisa : i.nominal);
const URUT: Record<Urut, (a: Item, b: Item) => number> = {
  terbaru: (a, b) => (a.umurHari ?? 1e9) - (b.umurHari ?? 1e9) || b.id.localeCompare(a.id),
  umur: (a, b) => (b.umurHari ?? -1) - (a.umurHari ?? -1),
  'jatuh-tempo': (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
  nominal: (a, b) => angka(b) - angka(a),
};
/** Langkah aksi tiap tahap dibangun bertahap (F2-B..F2-E); sampai itu panel menampilkan informasi saja. */
const AKSI_MENYUSUL: Record<KunciTahap, string> = {
  pajak: 'Verifikasi pajak', persetujuan: 'Persetujuan Fin. Mgr / CFO (e-approve)',
  jurnal: 'Jurnal COA', bayar: 'Pembayaran',
};

export function AntreanFinance({ tahapAwal }: { tahapAwal?: KunciTahap | undefined }) {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [tahap, setTahap] = useState<KunciTahap>(tahapAwal ?? 'pajak');
  const [q, setQ] = useState('');
  const [urut, setUrut] = useState<Urut>('terbaru');
  const [sel, setSel] = useState<string | null>(null);
  const [detailHP, setDetailHP] = useState(false);
  const [info, setInfo] = useState<{ jenis: 'ok' | 'warn'; teks: string } | null>(null);
  const [pilih, setPilih] = useState<Set<string>>(new Set());

  const muat = useCallback(async () => {
    try { setData(await api<Data>('/api/finance/queues', { method: 'GET' })); setGalat(null); }
    catch (e) { setGalat(errMessage(e)); }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  const pilihTahap = (t: KunciTahap) => {
    setTahap(t); setSel(null); setDetailHP(false); setPilih(new Set());
    try { window.history.replaceState(null, '', `/finance?tahap=${t}`); } catch { /* abaikan */ }
  };
  const tampil = useMemo(() => {
    if (!data) return [];
    const t = q.trim().toLowerCase();
    return data.items.filter((i) => i.tahap === tahap && (!t || [i.id, i.vendorNama, i.noInvoice, i.poNumber, i.pic, i.brand, i.departement].some((s) => s.toLowerCase().includes(t))))
      .sort(URUT[urut]);
  }, [data, tahap, q, urut]);

  const terpilih = useMemo(() => (data && (tahap === 'jurnal' || tahap === 'bayar') ? data.items.filter((i) => i.tahap === tahap && pilih.has(i.id)) : []), [data, tahap, pilih]);
  const kepala = <div className="inbox-top"><h1 className="page-h">Antrean Finance</h1></div>;
  if (galat && !data) return <>{kepala}<Pesan jenis="err">{galat} <button type="button" className="link" onClick={() => void muat()}>Coba lagi</button></Pesan></>;
  if (!data) return <>{kepala}<Skeleton baris={4} /></>;

  const ring = data.tahap.find((t) => t.kunci === tahap)!;
  const selesai = (p: { jenis: 'ok' | 'warn'; teks: string }, ulang: boolean) => { setInfo(p); setSel(null); setDetailHP(false); setPilih(new Set()); if (ulang) void muat(); };
  const bisaPilih = (tahap === 'jurnal' || tahap === 'bayar') && ring.bisaAksi;
  // Tahap pajak (bisa aksi): daftar kartu -> klik membuka ruang kerja verifikasi penuh (desain 2), bukan panel samping.
  const ruangPajak = tahap === 'pajak' && data.peran.staff && ring.bisaAksi; // COO (bukan staff) memakai panel samping untuk e-approve
  const dokRuang = ruangPajak ? tampil.find((i) => i.id === sel) ?? null : null;
  const cur = ruangPajak ? null : tampil.find((i) => i.id === sel) ?? (!detailHP ? tampil[0] ?? null : null);

  return (
    <>
      {kepala}
      <div className="toast-wadah"><Toast isi={info} onTutup={() => setInfo(null)} /></div>
      {data.basi && <Pesan jenis="warn">Data mungkin belum terbaru (Google Sheets sedang lambat). Angka di bawah dari salinan beberapa menit lalu. <button type="button" className="link" onClick={() => void muat()}>Muat ulang</button></Pesan>}
      {/* Toolbar seperti Pengajuan saya: tahap = segmented tabs (kiri), cari + urut (kanan). */}
      <div className="toolbar fin-toolbar">
        <div className="fin-tahap" role="tablist" aria-label="Tahap Finance">
          {data.tahap.map((t) => (
            <button key={t.kunci} type="button" role="tab" aria-selected={t.kunci === tahap} className={`fin-tab${t.kunci === tahap ? ' aktif' : ''}${t.bisaAksi && t.jumlah > 0 ? ' perlu' : ''}`} onClick={() => pilihTahap(t.kunci)}>
              <span className="fin-tab-l">{t.label}</span>
              <span className="fin-tab-n num">{t.jumlah}</span>
              <span className="sr-only">, {t.jumlah ? rupiah(t.total) : 'kosong'}</span>
            </button>
          ))}
        </div>
        {ring.jumlah > 0 && !dokRuang && <div className="fin-alat">
          <div className="cari"><input type="search" aria-label="Cari di antrean" placeholder="Cari ID, vendor, brand, invoice, PIC" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <label className="fin-urut"><span className="sr-only">Urutkan</span>
            <select value={urut} onChange={(e) => setUrut(e.target.value as Urut)}>
              <option value="terbaru">Terbaru</option><option value="umur">Terlama di tahap</option><option value="jatuh-tempo">Jatuh tempo terdekat</option><option value="nominal">Nominal terbesar</option>
            </select>
          </label>
        </div>}
      </div>
      <p className="muted cap fin-ringkas">
        {ring.jumlah} dokumen · {ring.kunci === 'bayar' ? 'sisa tagihan' : 'total'} {rupiah(ring.total)}{ring.tertuaHari !== null ? ` · tertua ${umurTeks(ring.tertuaHari)}` : ''} · dikerjakan {ring.aktor}{ring.bisaAksi ? '' : ' (Anda hanya melihat)'}
      </p>

      {ring.jumlah === 0 ? (
        <div className="kosong" role="status"><h2>Tidak ada dokumen di tahap ini</h2><p className="muted">Dokumen akan muncul di sini setelah tahap sebelumnya selesai.</p></div>
      ) : (
        <>
        {dokRuang ? (
          dokRuang.perluCOO && !dokRuang.persetujuan?.coo
            ? <div className="vp"><h3 className="ds-h">{dokRuang.id} · {dokRuang.vendorNama || '—'}</h3><Pesan jenis="warn">Dokumen General Affairs ini diajukan dengan nominal mulai Rp 5.000.000, jadi menunggu persetujuan COO dulu. Verifikasi pajak dibuka setelah COO menyetujui.</Pesan><div className="ip-aksi"><button type="button" className="btn btn-secondary" onClick={() => { setSel(null); setDetailHP(false); }}>Kembali ke daftar</button></div></div>
            : <FormVerifikasiPajak key={`${dokRuang.id}|${dokRuang.etag}`} dok={dokRuang} onSelesai={selesai} onKembali={() => { setSel(null); setDetailHP(false); }} />
        ) : (
        <div className="inbox-wrap"><div className={`inbox${detailHP ? ' hp-detail' : ''}${ruangPajak ? ' hanya-daftar' : ''}`}>
          <section className="inbox-list" aria-label={ring.label}>
            {tampil.length === 0 ? <p className="muted" role="status">Tidak ada yang cocok dengan kata kunci.</p> : (
              <div className={ruangPajak ? 'fin-tabel' : undefined}>
              {/* Kepala kolom hanya tampilan (layar lebar, daftar penuh); tiap baris tetap membawa label sendiri untuk pembaca layar. */}
              {ruangPajak && <div className="daftar-head" aria-hidden="true"><span>Vendor</span><span>ID</span><span>Brand</span><span>Umur</span><span>Jatuh tempo</span><span>Keterangan</span><span className="kanan">Nominal</span></div>}
              <ul className="ib-daftar">
                {tampil.map((i) => (
                  <li key={i.id} className={`inbox-row${cur?.id === i.id ? ' aktif' : ''}`}>
                    <button type="button" className="ib-kartu" aria-current={cur?.id === i.id ? 'true' : undefined} onClick={() => { setSel(i.id); setDetailHP(true); }}>
                      <span className="ib-h">
                        <span className="ib-v">{i.vendorNama || '—'}</span>
                        <span className="ib-meta"><span className="dok-id num">{i.id}</span><span className="ib-brand">{i.brand || '—'}</span><span className="ib-umur">{umurTeks(i.umurHari) || i.tanggal}</span>
                          <span className="fin-badges">{i.tahap === 'pajak' && i.perluCOO && !i.persetujuan?.coo && <span className="badge-tunggu">Menunggu COO</span>}{i.persetujuan?.finMgr && !i.persetujuan.cfo && i.perluCFO && <span className="badge-tunggu">Menunggu CFO</span>}{i.blokirBayar && <span className="badge-saya">Belum boleh dibayar</span>}{i.ajuanSendiri && <span className="badge-saya">Ajuan Anda</span>}{i.perluCOO && <span className="badge-cfo">COO</span>}{i.perluCFO && <span className="badge-cfo">CFO</span>}</span></span>
                      </span>
                      <span className="ib-b">
                        <span className="ib-k"><span className="ib-dt">{i.jatuhTempoLewat ? 'Lewat jatuh tempo' : 'Jatuh tempo'}</span><span className={`ib-dd num${i.jatuhTempoLewat ? ' lewat' : ''}`}>{i.dueDate || '—'}</span></span>
                        <span className="ib-k kanan"><span className="ib-dt">{i.tahap === 'bayar' ? 'Sisa tagihan' : 'Nominal'}</span><span className="ib-dd ib-n num">{rupiah(angka(i))}</span></span>
                      </span>
                    </button>
                    {bisaPilih && <label className="pilih-tap"><input type="checkbox" className="pilih-cb" aria-label={`Pilih ${i.id} untuk ${tahap === 'bayar' ? 'dibayar' : 'dijurnal'} sekaligus`} checked={pilih.has(i.id)}
                      onChange={(e) => setPilih((p) => { const n = new Set(p); if (e.target.checked) n.add(i.id); else n.delete(i.id); return n; })} /></label>}
                  </li>
                ))}
              </ul>
              </div>
            )}
          </section>

          {cur && (
            <>
              <section className="inbox-detail" aria-label="Detail dokumen">
                <button type="button" className="link kembali" onClick={() => { setSel(null); setDetailHP(false); }}>← Kembali ke daftar</button>
                <div className="ds-kepala">
                  <div className="ds-vendor">
                    <h2 className="ds-nama">{cur.vendorNama || '—'}</h2>
                    <p className="ds-sub num">{cur.id} · {cur.tanggal}</p>
                  </div>
                  <div className="ds-aksi">
                    {cur.punyaLampiran ? <LampiranPopup id={cur.id} label="Lihat lampiran invoice" kelas="btn btn-secondary btn-sm" ikon={<IkonKlip />} /> : <span className="muted cap">Tidak ada lampiran</span>}
                    {/* Buka voucher di tab baru + dialog cetak otomatis (pilih "Save as PDF"). Hak akses tetap dicek halaman voucher (I13). */}
                    <a className="btn btn-secondary btn-sm" href={`/pengajuan/${encodeURIComponent(cur.id)}/voucher?unduh=1`} target="_blank" rel="noopener noreferrer"><IkonUnduh />Download voucher</a>
                  </div>
                </div>
                {cur.ajuanSendiri && cur.tahap === 'pajak' && <Pesan jenis="warn">Ini ajuan Anda sendiri. Verifikasi pajaknya harus dilakukan rekan Finance lain.</Pesan>}
                <div className="ds">
                  <h3 className="ds-h">Pengaju</h3>
                  <dl className="ds-grid"><Info l="Diajukan oleh" v={cur.pic} /><Info l="Brand / Departemen" v={[cur.brand, cur.departement].filter(Boolean).join(' / ')} /><Info l="Tipe" v={cur.tipe} /></dl>
                </div>
                <div className="ds">
                  <h3 className="ds-h">Dokumen</h3>
                  <dl className="ds-grid">
                    <Info l="Keperluan" v={cur.description} /><Info l="No. Invoice" v={cur.noInvoice} />
                    <Info l="No. P.O" v={cur.poNumber !== '-' ? cur.poNumber : ''} /><Info l="Jatuh tempo" v={cur.dueDate} />
                  </dl>
                </div>
                <a className="link" href={`/pengajuan/${encodeURIComponent(cur.id)}`}>Buka detail lengkap & riwayat →</a>
              </section>

              <aside className="inbox-aksi" aria-label="Rincian">
                {terpilih.length > 0 ? <>
                  {/* Bulk (jurnal/bayar): ringkasan = item yang DICENTANG, bukan dokumen yang sedang dibuka. */}
                  <div className="fin-st"><span className="pill-st biru">{terpilih.length} dokumen dicentang</span></div>
                  <span className="ds-l">{tahap === 'bayar' ? 'Total sisa tagihan' : 'Total nominal'}</span>
                  <div className="ip-angka num">{rupiah(terpilih.reduce((a, i) => a + angka(i), 0))}</div>
                  <dl className="ip-rincian">
                    {terpilih.map((i) => <div key={i.id}><dt>{i.id} · {i.vendorNama || '—'}</dt><dd className="num">{rupiah(angka(i))}</dd></div>)}
                    <div className="ip-total"><dt>Total</dt><dd className="num">{rupiah(terpilih.reduce((a, i) => a + angka(i), 0))}</dd></div>
                  </dl>
                </> : <>
                <div className="fin-st"><StatusPill status={cur.status} /></div>
                <span className="ds-l">{cur.tahap === 'bayar' ? 'Sisa tagihan' : 'Nominal akhir'}</span>
                <div className="ip-angka num">{rupiah(angka(cur))}</div>
                {!(cur.tahap === 'pajak' && ring.bisaAksi) && <dl className="ip-rincian">
                  {cur.dpp > 0 && <div><dt>DPP</dt><dd className="num">{rupiah(cur.dpp)}</dd></div>}
                  {cur.ppnAmount > 0 && <div><dt>PPN</dt><dd className="num">{rupiah(cur.ppnAmount)}</dd></div>}
                  {cur.pphAmount > 0 && <div><dt>PPh {cur.jenisPPh !== '-' ? cur.jenisPPh : ''}</dt><dd className="num">- {rupiah(cur.pphAmount)}</dd></div>}
                  {cur.totalPaid > 0 && <div><dt>Sudah dibayar</dt><dd className="num">{rupiah(cur.totalPaid)}</dd></div>}
                  <div className="ip-total"><dt>Nominal akhir</dt><dd className="num">{rupiah(cur.nominal)}</dd></div>
                </dl>}
                {cur.perluCOO && <p className="cap"><span className="badge-cfo">Butuh persetujuan COO</span> <span className="hint">Dokumen General Affairs yang diajukan mulai Rp 5.000.000.</span></p>}
                {cur.perluCFO && <p className="cap"><span className="badge-cfo">Butuh persetujuan CFO</span></p>}
                </>}
                {cur.tahap === 'jurnal' && ring.bisaAksi
                  ? <FormJurnal key="jurnal" target={terpilih.length ? terpilih : [cur]} onSelesai={selesai} />
                  : cur.tahap === 'bayar' && ring.bisaAksi
                  ? <FormBayar key="bayar" target={terpilih.length ? terpilih : [cur]} onSelesai={selesai} />
                  : cur.tahap === 'pajak' && data.peran.coo && cur.perluCOO && !cur.persetujuan?.coo
                  ? <FormPersetujuanFinance key={`${cur.id}|${cur.etag}`} dok={cur} peran={data.peran} onSelesai={selesai} />
                  : cur.tahap === 'persetujuan' && (data.peran.finMgr || data.peran.cfo || data.peran.staff)
                  ? <FormPersetujuanFinance key={`${cur.id}|${cur.etag}`} dok={cur} peran={data.peran} onSelesai={selesai} />
                  : <p className="muted cap fin-menyusul">{ring.bisaAksi ? <>Aksi &ldquo;{AKSI_MENYUSUL[cur.tahap]}&rdquo; tersedia di pembaruan berikutnya.</> : <>Tahap ini dikerjakan {ring.aktor}. Anda hanya melihat.</>}</p>}
              </aside>
            </>
          )}
        </div></div>
        )}
        </>
      )}
    </>
  );
}
