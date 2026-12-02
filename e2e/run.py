# End-to-end check of the production build in real Chromium. See README, "Pengujian".
import os, re, sys, json, tempfile
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('GIZIKALK_URL', 'http://localhost:4173/')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = tempfile.mkdtemp(prefix='gizikalk-e2e-')
FIXTURE = os.path.join(HERE, 'tkpi-uji.csv')
errors = []
passed = []

def ok(msg): passed.append(msg); print('PASS', msg)

def energies(page, scope='.ledger-energy'):
    return [t.strip() for t in page.locator(f'{scope} .big .sr-only').all_inner_texts()]

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('dialog', lambda d: d.accept())

    # 1 load, empty dashboard
    page.goto(BASE)
    expect(page.get_by_role('heading', level=1)).to_be_visible()
    expect(page.locator('.hero-num')).to_have_text('—')
    ok('dashboard loads with empty state')

    # 2 import TKPI-format CSV through the real dialog
    page.goto(BASE + '#/database')
    page.get_by_role('button', name='Impor data').first.click()
    dlg = page.locator('dialog[open]')
    dlg.get_by_label('Edisi / versi dataset').fill('uji 1')
    dlg.get_by_label('Berkas').set_input_files(FIXTURE)
    dlg.get_by_role('button', name='Periksa berkas').click()
    expect(dlg).to_contain_text('2')
    expect(dlg).to_contain_text('makanan siap diimpor')
    expect(dlg).to_contain_text('melebihi batas fisik')
    dlg.get_by_role('button', name='Impor ke basis data').click()
    expect(page.locator('dialog[open]')).to_have_count(0)
    expect(page.get_by_role('button', name='Contoh uji goreng')).to_be_visible()
    ok('TKPI-format import (valid rows imported, impossible row skipped with reason)')

    # 3 calculator with live calculation
    page.goto(BASE + '#/kalkulator')
    page.get_by_label('Cari makanan atau minuman').fill('goreng')
    page.get_by_role('option', name=re.compile('Contoh uji goreng')).click()
    page.get_by_label('Jumlah', exact=True).fill('200')
    expect(page.locator('.ledger-energy .big').nth(1)).to_contain_text('500')
    assert energies(page) == ['250', '500'], energies(page)
    expect(page.locator('.ledger').first).to_contain_text('Data tidak tersedia')
    ok('200 g × 250 kcal/100 g = 500 kcal, live; missing fiber shown as "Data tidak tersedia"')

    # gross weight with BDD 70% => 100 g gross = 70 g edible = 175 kcal
    page.get_by_label('Jumlah', exact=True).fill('100')
    page.get_by_label(re.compile('Berat yang saya timbang masih termasuk')).check()
    expect(page.locator('.ledger-energy .big').nth(1)).to_contain_text('175')
    page.get_by_label(re.compile('Berat yang saya timbang masih termasuk')).uncheck()
    ok('gross weight corrected with documented BDD (100 g → 175 kcal)')

    # ml with no density is refused, not guessed
    page.get_by_label('Satuan').select_option('ml')
    expect(page.locator('p.err').filter(has_text='Kerapatan')).to_be_visible()
    page.get_by_label('Satuan').select_option('g')
    page.get_by_label('Jumlah', exact=True).fill('200')
    ok('mL → g refused without density')

    # 4 add to diary
    page.get_by_role('button', name='Tambah ke catatan').click()
    d = page.locator('dialog[open]')
    expect(d).to_contain_text('500')
    d.get_by_role('button', name='Tambahkan').click()
    expect(page.locator('dialog[open]')).to_have_count(0)
    page.goto(BASE + '#/dashboard')
    expect(page.locator('.hero-num .sr-only')).to_have_text('500')
    ok('added to diary; dashboard total 500 kcal')

    # 5 persistence after reload
    page.reload()
    expect(page.locator('.hero-num .sr-only')).to_have_text('500')
    page.goto(BASE + '#/catatan')
    expect(page.get_by_text('Contoh uji goreng').first).to_be_visible()
    ok('data persists after reload (IndexedDB)')

    # 6 edit diary entry amount
    page.get_by_role('button', name='Ubah Contoh uji goreng').click()
    d = page.locator('dialog[open]')
    d.get_by_label(re.compile('Jumlah')).fill('100')
    d.get_by_role('button', name='Simpan perubahan').click()
    expect(page.locator('dialog[open]')).to_have_count(0)   # wait for the save to finish, like a person would
    page.goto(BASE + '#/dashboard')
    expect(page.locator('.hero-num .sr-only')).to_have_text('250')
    ok('editing a diary entry recalculates daily totals (100 g → 250 kcal)')

    # 7 recipe: per serving + per 100 g from measured final weight
    page.goto(BASE + '#/resep')
    page.get_by_role('button', name='Tambah bahan').click()
    page.get_by_role('region', name='Pilih bahan').get_by_label('Cari makanan atau minuman').fill('segar')
    page.get_by_role('option', name=re.compile('Contoh uji segar')).click()
    page.get_by_label('Jumlah Contoh uji segar').fill('200')
    page.get_by_role('button', name='Tambah bahan').click()
    page.get_by_role('region', name='Pilih bahan').get_by_label('Cari makanan atau minuman').fill('goreng')
    page.get_by_role('option', name=re.compile('Contoh uji goreng')).click()
    page.get_by_label('Jumlah Contoh uji goreng').fill('100')
    page.get_by_label('Jumlah porsi').fill('2')
    page.get_by_label('Berat akhir setelah dimasak').fill('150')
    aside = page.locator('aside[aria-label="Hasil resep"]')
    expect(aside.locator('.ledger-energy .big').nth(2)).to_contain_text('300')
    assert energies(page, 'aside[aria-label="Hasil resep"] .ledger-energy') == ['450', '225', '300'], energies(page, 'aside[aria-label="Hasil resep"] .ledger-energy')
    ok('recipe: total 450, per serving 225, per 100 g (150 g final) 300')

    # fiber is partial because one ingredient lacks it
    aside.locator('summary').click()
    expect(aside.locator('.partial').first).to_be_visible()
    ok('partial data marked with ≥')

    page.get_by_label('Nama resep').fill('Resep uji')
    page.get_by_role('button', name='Simpan resep').click()
    page.get_by_role('button', name=re.compile('Tersimpan')).click()
    expect(page.get_by_text('Resep uji').first).to_be_visible()
    ok('recipe saved and listed')

    # 8 custom food (per 100 mL) + beverage with water and ice
    page.goto(BASE + '#/tersimpan')
    page.get_by_role('button', name='Tambah makanan sendiri').click()
    d = page.locator('dialog[open]')
    d.get_by_label('Nama makanan').fill('Susu uji')
    d.get_by_label('Nilai gizi dihitung').select_option('per100ml')
    d.get_by_label('Energi').fill('60')
    d.get_by_label('Protein').fill('3')
    d.get_by_label('Karbohidrat').fill('5')
    d.get_by_label('Lemak total').fill('3')
    d.get_by_role('button', name='Simpan makanan').click()
    expect(page.locator('dialog[open]')).to_have_count(0)
    ok('custom food created')

    page.goto(BASE + '#/resep')
    page.get_by_role('button', name='Baru', exact=True).click()
    page.get_by_role('button', name='Minuman', exact=True).click()
    page.get_by_role('button', name='Air putih').click()
    page.get_by_role('button', name='Es batu').click()
    page.get_by_role('button', name='Tambah bahan').click()
    page.get_by_role('region', name='Pilih bahan').get_by_label('Cari makanan atau minuman').fill('susu uji')
    page.get_by_role('option', name=re.compile('Susu uji')).click()
    page.get_by_label('Jumlah Susu uji').fill('150')
    aside = page.locator('aside[aria-label="Hasil resep"]')
    expect(aside).to_contain_text('Isi volume minuman jadi')
    page.get_by_label('Volume minuman jadi').fill('250')
    assert energies(page, 'aside[aria-label="Hasil resep"] .ledger-energy') == ['90', '90', '36'], energies(page, 'aside[aria-label="Hasil resep"] .ledger-energy')
    ok('beverage: milk 150 mL = 90 kcal, water+ice add 0, per 100 mL of 250 mL = 36; no volume guessed')

    # 9 compare
    page.goto(BASE + '#/database')
    page.get_by_label('Bandingkan Contoh uji goreng').check()
    page.get_by_label('Bandingkan Contoh uji segar').check()
    page.get_by_role('button', name='Bandingkan', exact=True).click()
    cd = page.locator('dialog[open]')
    expect(cd).to_contain_text('Energi')
    expect(cd).to_contain_text('150')   # 250 - 100 delta
    cd.get_by_role('button', name='Selesai').click()
    ok('comparison shows numeric deltas')

    # 10 export CSV / JSON, wipe, restore
    page.goto(BASE + '#/pengaturan')
    with page.expect_download() as dl:
        page.get_by_role('button', name='Ekspor semua data (JSON)').click()
    dl.value.save_as(OUT + '/backup.json')
    backup = json.load(open(OUT + '/backup.json'))
    assert backup['app'] == 'GiziKalk' and len(backup['diary']) == 1 and len(backup['recipes']) == 1, backup.keys()
    with page.expect_download() as dl2:
        page.get_by_role('button', name='Ekspor riwayat makan (CSV)').click()
    dl2.value.save_as(OUT + '/riwayat.csv')
    csv = open(OUT + '/riwayat.csv', encoding='utf-8-sig').read()
    assert 'Contoh uji goreng' in csv and ',250,' in csv, csv
    ok('JSON backup and CSV export downloaded with correct content')

    page.get_by_label('Ketik HAPUS untuk mengonfirmasi').fill('HAPUS')
    page.get_by_role('button', name='Hapus semua').click()
    expect(page.locator('.toast', has_text='Semua data dihapus')).to_be_visible()
    page.goto(BASE + '#/dashboard')
    expect(page.locator('.hero-num')).to_have_text('—')
    page.goto(BASE + '#/pengaturan')
    page.get_by_label('Pulihkan dari cadangan JSON').set_input_files(OUT + '/backup.json')
    page.get_by_role('button', name='Pulihkan', exact=True).click()
    expect(page.locator('.toast', has_text='Data dipulihkan')).to_be_visible()
    page.goto(BASE + '#/dashboard')
    expect(page.locator('.hero-num .sr-only')).to_have_text('250')
    ok('clear-all with confirmation, then restore from JSON')

    # corrupted backup rejected
    open(OUT + '/bad.json', 'w').write('{"app":"Lain"}')
    page.goto(BASE + '#/pengaturan')
    page.get_by_label('Pulihkan dari cadangan JSON').set_input_files(OUT + '/bad.json')
    expect(page.get_by_text('bukan cadangan GiziKalk')).to_be_visible()
    ok('foreign JSON rejected')

    # 11 barcode lookup fails gracefully (sandbox has no route to OFF)
    page.goto(BASE + '#/database')
    page.get_by_role('button', name='Produk kemasan').first.click()
    d = page.locator('dialog[open]')
    d.get_by_label('Nomor barcode (EAN/UPC)').fill('4006381333931')
    d.get_by_role('button', name='Cari produk').click()
    expect(d.get_by_role('alert')).to_be_visible(timeout=20000)
    expect(d.get_by_role('button', name='Coba lagi')).to_be_visible()
    print('   error shown:', d.get_by_role('alert').inner_text().replace('\n', ' ')[:140])
    page.keyboard.press('Escape')
    expect(page.locator('dialog[open]')).to_have_count(0)
    ok('barcode lookup error state + retry button; Esc closes dialog')

    # scanner: permission explanation first, unsupported browsers fall back
    page.get_by_role('button', name='Produk kemasan').first.click()
    page.locator('dialog[open]').get_by_role('button', name=re.compile('Pindai kamera')).click()
    txt = page.locator('dialog[open] .dlg-body').inner_text()
    assert ('Izinkan' in txt) or ('belum mendukung' in txt), txt[:300]
    ok('scanner shows consent step or manual fallback (no camera started silently)')
    page.keyboard.press('Escape')

    # 12 layouts across widths: no horizontal overflow
    routes = ['dashboard', 'pindai', 'kalkulator', 'resep', 'database', 'catatan', 'analisis', 'tersimpan', 'pengaturan', 'sumber']
    bad = []
    for w, h in [(360, 740), (390, 844), (768, 1024), (1024, 768), (1440, 900)]:
        page.set_viewport_size({'width': w, 'height': h})
        for r in routes:
            page.goto(BASE + '#/' + r)
            page.wait_for_timeout(250)
            over = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            if over > 1: bad.append((w, r, over))
    assert not bad, bad
    ok('no horizontal overflow on 10 routes × 5 widths (360/390/768/1024/1440)')

    # screenshots
    for w, h, tag in [(1440, 900, 'desktop'), (390, 844, 'mobile')]:
        page.set_viewport_size({'width': w, 'height': h})
        for r in ['dashboard', 'kalkulator', 'resep', 'catatan']:
            page.goto(BASE + '#/' + r)
            page.wait_for_timeout(700)
            page.screenshot(path=f'{OUT}/{tag}-{r}.png', full_page=False)

    # 13 offline after service worker install
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.goto(BASE + '#/dashboard')
    page.evaluate('navigator.serviceWorker.ready.then(() => true)')
    page.reload(); page.wait_for_timeout(1500)
    controlled = page.evaluate('!!navigator.serviceWorker.controller')
    ctx.set_offline(True)
    page.reload()
    expect(page.locator('.brand-name').first).to_be_visible(timeout=10000)
    page.goto(BASE + '#/kalkulator')
    expect(page.get_by_role('heading', level=1)).to_have_text('Kalkulator Makanan')
    ok(f'works offline after first visit (service worker controlling: {controlled})')
    ctx.set_offline(False)

    b.close()

print('\nconsole/page errors:', errors if errors else 'none')
print(f'\n{len(passed)} checks passed. Screenshots and exports are in {OUT}')
