let users = JSON.parse(localStorage.getItem('fifo_users')) || [];
let currentUser = null;
let isLoginMode = true;
let loginAttempts = 0;
let isLocked = false;
let myChart = null;

// BINLIK AYIRICI (1.250,00 TL)
function formatPara(sayi) {
    if (isNaN(sayi) || sayi === null) return "0,00";
    return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(sayi);
}

// AUTH MANTIĞI
function toggleAuth() {
    isLoginMode = !isLoginMode;
    const title = document.getElementById('auth-title');
    const mainBtn = document.getElementById('auth-main-btn');
    const toggleText = document.getElementById('toggle-text');

    if (isLoginMode) {
        title.innerText = "Hoş Geldiniz";
        mainBtn.innerText = "Giriş Yap";
        toggleText.innerHTML = "Hesabınız yok mu? <span>Kayıt Olun</span>";
    } else {
        title.innerText = "Yeni Hesap Aç";
        mainBtn.innerText = "Hesap Oluştur";
        toggleText.innerHTML = "Zaten hesabınız var mı? <span>Giriş Yapın</span>";
    }
}

function handleAuth() {
    if (isLocked) return;
    const u = document.getElementById('auth-user').value.trim();
    const p = document.getElementById('auth-pass').value.trim();
    if (!u || !p) return alert("Lütfen alanları doldurun.");

    if (isLoginMode) {
        const found = users.find(x => x.username === u && x.password === p);
        if (found) { currentUser = found; loginSuccess(); }
        else { 
            loginAttempts++; 
            if (loginAttempts >= 3) lockSystem(); 
            else alert(`Hatalı giriş! Deneme: ${loginAttempts}/3`); 
        }
    } else {
        if (users.find(x => x.username === u)) return alert("Bu isim zaten alınmış.");
        users.push({ username: u, password: p, data: { alimlar: [], satislar: [], giderler: [] } });
        localStorage.setItem('fifo_users', JSON.stringify(users));
        alert("Hesap başarıyla oluşturuldu."); toggleAuth();
    }
}

function loginSuccess() {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('main-app').style.display = 'block';
    if(currentUser.username === "admin") {
        document.getElementById('admin-panel').style.display = 'block';
        updateAdminTable();
    }
    document.getElementById('user-display').innerText = currentUser.username;
    updateUI();
}

// FIFO VE HESAPLAMA
function updateUI() {
    if (!currentUser) return;
    const tbody = document.querySelector('#stok-table tbody');
    tbody.innerHTML = "";

    // Stoklar
    currentUser.data.alimlar.filter(x => x.kalan > 0).forEach(x => {
        tbody.innerHTML += `<tr><td>📦 ${x.urun}</td><td>${x.kalan} Adet</td><td>${formatPara(x.maliyet)} TL</td><td>${x.tarih}</td></tr>`;
    });

    // Giderler
    currentUser.data.giderler.forEach(g => {
        tbody.innerHTML += `<tr style="color:#ef4444"><td>💸 ${g.ad}</td><td>${g.kat}</td><td>${formatPara(g.tutar)} TL</td><td>${g.tarih}</td></tr>`;
    });

    // Finansallar (NaN Hatası Önleme)
    const stokV = currentUser.data.alimlar.reduce((s, x) => s + (x.kalan * x.maliyet), 0) || 0;
    const ciroV = currentUser.data.satislar.reduce((s, x) => s + (x.miktar * x.fiyat * (1+x.kdv)), 0) || 0;
    const brutKar = currentUser.data.satislar.reduce((s, x) => s + (x.miktar * x.fiyat) - x.maliyet, 0) || 0;
    const giderV = currentUser.data.giderler.reduce((s, x) => s + x.tutar, 0) || 0;
    const netKar = brutKar - giderV;

    document.getElementById('stok-val').innerText = formatPara(stokV) + " TL";
    document.getElementById('ciro-val').innerText = formatPara(ciroV) + " TL";
    document.getElementById('kar-val').innerText = formatPara(netKar) + " TL";

    renderChart(brutKar, giderV);
}

function stokEkle() {
    const n = document.getElementById('input-adi').value;
    const m = parseFloat(document.getElementById('input-miktar').value);
    const f = parseFloat(document.getElementById('input-fiyat').value);
    if (!n || isNaN(m)) return alert("Geçerli veri girin.");
    currentUser.data.alimlar.push({ urun: n, miktar: m, kalan: m, maliyet: f, tarih: new Date().toLocaleDateString() });
    saveAndRefresh();
}

function satisYap() {
    const n = document.getElementById('input-adi').value;
    let m = parseFloat(document.getElementById('input-miktar').value);
    const f = parseFloat(document.getElementById('input-fiyat').value);
    const kdv = parseFloat(document.getElementById('kdv-oran').value);
    let stoklar = currentUser.data.alimlar.filter(x => x.urun === n && x.kalan > 0);
    if (stoklar.reduce((s, x) => s + x.kalan, 0) < m) return alert("Yetersiz stok!");
    
    let smm = 0; let mik = m;
    for (let s of currentUser.data.alimlar) {
        if (s.urun === n && s.kalan > 0 && mik > 0) {
            let dus = Math.min(s.kalan, mik);
            smm += dus * s.maliyet;
            s.kalan -= dus; mik -= dus;
        }
    }
    currentUser.data.satislar.push({ urun: n, miktar: m, fiyat: f, kdv, maliyet: smm });
    saveAndRefresh();
}

function giderEkle() {
    const n = document.getElementById('gider-adi').value;
    const t = parseFloat(document.getElementById('gider-tutar').value);
    const k = document.getElementById('gider-kat').value;
    if (!n || isNaN(t)) return alert("Gider bilgilerini girin.");
    currentUser.data.giderler.push({ ad: n, tutar: t, kat: k, tarih: new Date().toLocaleDateString() });
    saveAndRefresh();
}

function saveAndRefresh() {
    const idx = users.findIndex(x => x.username === currentUser.username);
    users[idx] = currentUser;
    localStorage.setItem('fifo_users', JSON.stringify(users));
    updateUI();
}

function renderChart(kar, gider) {
    const ctx = document.getElementById('mainChart').getContext('2d');
    if (myChart) myChart.destroy();
    myChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Kâr', 'Giderler'],
            datasets: [{ data: [kar < 0 ? 0 : kar, gider], backgroundColor: ['#10b981', '#ef4444'] }]
        },
        options: { maintainAspectRatio: false }
    });
}

async function generatePDF() {
    const { jsPDF } = window.jspdf;
    const element = document.getElementById('main-app');
    const btns = document.querySelectorAll('button');
    btns.forEach(b => b.style.display = 'none');
    const canvas = await html2canvas(element, { scale: 2 });
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, (canvas.height * 210) / canvas.width);
    pdf.save("Smart-FIFO_Rapor.pdf");
    btns.forEach(b => b.style.display = 'inline-block');
}

function logout() { location.reload(); }
function resetData() { if(confirm("Tüm veriler silinsin mi?")) { currentUser.data = { alimlar: [], satislar: [], giderler: [] }; saveAndRefresh(); } }