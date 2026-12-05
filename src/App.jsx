import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import * as faceapi from '@vladmandic/face-api';

const SUPA_URL = 'https://kbssycdbijbnfjxtzjch.supabase.co';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtic3N5Y2RiaWpibmZqeHR6amNoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzOTU3MjUsImV4cCI6MjExMTk3MTcyNX0.OksszgMJT1KN3KRHzq6LQ0e1RAsEwajgWBrhFd96hYU';
const supabase = createClient(SUPA_URL, SUPA_KEY);
const ADMIN_PIN = '2027';

export default function App() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [role, setRole] = useState(() => localStorage.getItem('ck_role') || 'Staff');
  const [tab, setTab] = useState('dashboard');
  const [staffList, setStaffList] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [auditLogs, setAuditLogs] = useState([
    { time: new Date().toLocaleTimeString(), actor: 'System', action: 'INIT', details: 'React + Supabase StaffTracker initialized' }
  ]);
  const [workStart, setWorkStart] = useState(() => localStorage.getItem('ck_work_start') || '08:00');
  const [workEnd, setWorkEnd] = useState(() => localStorage.getItem('ck_work_end') || '18:00');
  const [graceMins, setGraceMins] = useState(() => Number(localStorage.getItem('ck_grace_mins') || 15));
  const [idCardStaff, setIdCardStaff] = useState(null);
  const [editStaff, setEditStaff] = useState(null);
  const [approvedIp, setApprovedIp] = useState(() => localStorage.getItem('ck_office_ip') || '102.88.166.9');
  const [churchLat, setChurchLat] = useState(() => localStorage.getItem('ck_church_lat') || '');
  const [churchLng, setChurchLng] = useState(() => localStorage.getItem('ck_church_lng') || '');
  const [churchRadius, setChurchRadius] = useState(() => Number(localStorage.getItem('ck_church_radius') || 150));
  const [currentIp, setCurrentIp] = useState('');
  const [toast, setToast] = useState('');
  const [signedIn, setSignedIn] = useState(() => localStorage.getItem('ck_signed_in') === 'true');
  const [installPrompt, setInstallPrompt] = useState(null);

  // Inputs & Modals
  const [scanId, setScanId] = useState(() => localStorage.getItem('ck_scan_id') || '');
  const [loginModal, setLoginModal] = useState(false);
  const [modalRole, setModalRole] = useState('Staff');
  const [modalCred, setModalCred] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [showSelfReg, setShowSelfReg] = useState(false);
  const [regForm, setRegForm] = useState({ name: '', dept: '', title: '', phone: '', email: '', photo: '' });
  const [newStaff, setNewStaff] = useState({ name: '', dept: '', title: '', phone: '', email: '', photo: '' });
  const [staffSearch, setStaffSearch] = useState('');
  const [myEmail, setMyEmail] = useState('');
  const [adminProfile, setAdminProfile] = useState(() => JSON.parse(localStorage.getItem('ck_admin_profile') || '{"name":"Administrator","title":"System Administrator","dept":"Administration","email":"","photo":""}'));
  const [repFilter, setRepFilter] = useState('ALL');
  const [manualAtt, setManualAtt] = useState({ staffId: '', date: todayStr, inTime: '08:00', outTime: '18:00', status: 'Present' });

  // Camera & Face Capture
  const [camActive, setCamActive] = useState(false);
  const [facePhoto, setFacePhoto] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  // AI Agent
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState('');
  const [aiChat, setAiChat] = useState([
    { from: 'AI', text: 'Hello! Ask me: "summary", "who is late", "who is absent", "check network", or "export csv".' }
  ]);

  const playChime = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {}
  };

  const readPhotoFile = (file, cb) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => cb(e.target.result);
    reader.readAsDataURL(file);
  };

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') setInstallPrompt(null);
    } else {
      notify('On iPhone: tap Share (⬆️) → Add to Home Screen. On Android: tap ⋮ → Install App.');
    }
  };

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const logAudit = (action, details, actor = role) => {
    setAuditLogs(prev => [{ time: new Date().toLocaleTimeString(), actor, action, details }, ...prev].slice(0, 40));
  };

  const syncData = async () => {
    const [{ data: sData }, { data: aData }, { data: vData }] = await Promise.all([
      supabase.from('staff').select('*').order('id', { ascending: true }),
      supabase.from('attendance').select('*').order('created_at', { ascending: false }).limit(100),
      supabase.from('visitors').select('*').order('visited_at', { ascending: false }).limit(50)
    ]);
    if (sData) setStaffList(sData);
    if (aData) setAttendance(aData);
    if (vData) setVisitors(vData);
  };

  useEffect(() => {
    fetch('https://api.ipify.org?format=json')
      .then(r => r.json())
      .then(d => {
        if (d.ip) setCurrentIp(d.ip);
        const device = /Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop';
        fetch('https://ipapi.co/json/')
          .then(r2 => r2.json())
          .then(loc => {
            supabase.from('visitors').insert([{
              ip: d.ip || loc.ip || 'Unknown',
              city: loc.city || 'Unknown',
              region: loc.region || '',
              country: loc.country_name || 'Unknown',
              email: localStorage.getItem('ck_user_email') || 'Guest',
              device
            }]).then(() => {});
          })
          .catch(() => {
            supabase.from('visitors').insert([{
              ip: d.ip || 'Unknown',
              city: 'Unknown',
              region: '',
              country: 'Unknown',
              email: localStorage.getItem('ck_user_email') || 'Guest',
              device
            }]).then(() => {});
          });
      })
      .catch(() => {});
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => {},
        () => notify('📍 Please turn on your Phone GPS Location to sign in')
      );
    }
    const onBeforeInstall = (e) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    syncData();
    const timer = setInterval(syncData, 10000);
    const setPresence = (online) => {
      const sid = localStorage.getItem('ck_scan_id');
      const r = localStorage.getItem('ck_role');
      if (sid && r === 'Staff') {
        supabase.from('staff').update({ last_seen: online ? new Date().toISOString() : null }).eq('id', sid).then(() => {});
      }
    };
    const onOnline = () => setPresence(true);
    const onOffline = () => setPresence(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onOffline);
    const heartbeat = setInterval(() => setPresence(navigator.onLine), 10000);
    return () => { clearInterval(timer); clearInterval(heartbeat); window.removeEventListener('beforeinstallprompt', onBeforeInstall); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); window.removeEventListener('pagehide', onOffline); };
  }, []);

  const getDistanceMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const setCurrentAsChurchLocation = () => {
    if (!navigator.geolocation) return notify('Geolocation not supported on this device');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setChurchLat(lat);
        setChurchLng(lng);
        localStorage.setItem('ck_church_lat', lat);
        localStorage.setItem('ck_church_lng', lng);
        logAudit('CHURCH_GPS_SET', `Set Church GPS to ${lat}, ${lng} (${churchRadius}m)`, 'Admin');
        notify(`Church Location saved: ${lat}, ${lng}`);
      },
      () => notify('Please allow Location access to set Church Location')
    );
  };

  useEffect(() => {
    if (role === 'Admin' && currentIp && churchLat && churchLng && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        const dist = getDistanceMeters(pos.coords.latitude, pos.coords.longitude, Number(churchLat), Number(churchLng));
        if (dist <= Number(churchRadius)) {
          const allowed = approvedIp.split(',').map(s => s.trim()).filter(Boolean);
          if (!allowed.includes(currentIp)) {
            setApprovedIp(currentIp);
            localStorage.setItem('ck_office_ip', currentIp);
            logAudit('AUTO_IP_SYNC', `Router IP changed; auto-updated to ${currentIp}`, 'System');
            notify(`🔄 Router IP updated to ${currentIp}`);
          }
        }
      }, () => {});
    }
  }, [role, currentIp]);

  const isOnOfficeNetwork = (forRole = role) => {
    if (forRole === 'Admin') return true;
    if (!approvedIp) return true;
    const allowed = approvedIp.split(',').map(ip => ip.trim()).filter(Boolean);
    if (allowed.includes(currentIp)) return true;
    notify('Blocked: Staff must connect to Church Wi-Fi (4G or 5G)');
    return false;
  };

  const handleLoginSubmit = async () => {
    if (modalRole === 'Admin') {
      const gm = adminEmail.trim().toLowerCase();
      if (!gm.endsWith('@gmail.com')) return notify('Enter a valid Admin @gmail.com address');
      if (modalCred !== ADMIN_PIN) return notify('Invalid Admin PIN');
      setRole('Admin');
      setSignedIn(true);
      localStorage.setItem('ck_role', 'Admin');
      localStorage.setItem('ck_signed_in', 'true');
      localStorage.setItem('ck_user_email', modalRole === 'Admin' ? adminEmail.trim().toLowerCase() : (staffList.find(s => s.id === scanId)?.email || ''));
      setLoginModal(false);
      setModalCred('');
      logAudit('LOGIN', `Admin (${adminEmail.trim().toLowerCase()}) signed in`, 'Admin');
      setAdminEmail('');
      playChime();
      notify('Signed in as Administrator');
    } else {
      if (!isOnOfficeNetwork('Staff')) {
        if (churchLat && churchLng && navigator.geolocation) {
          const ok = await new Promise((resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const dist = getDistanceMeters(pos.coords.latitude, pos.coords.longitude, Number(churchLat), Number(churchLng));
                if (dist <= Number(churchRadius)) resolve(true);
                else { notify(`Outside Church Location (${Math.round(dist)}m away)`); resolve(false); }
              },
              () => { notify('Please turn on your Phone Location (GPS) to sign in'); resolve(false); }
            );
          });
          if (!ok) return;
        } else {
          return;
        }
      }
      const q = modalCred.trim().toLowerCase();
      const found = staffList.find(s => s.id.toLowerCase() === q || (s.phone && s.phone.toLowerCase() === q) || (s.email && s.email.toLowerCase() === q));
      if (!found) return notify('Staff not found. Please register.');
      setScanId(found.id);
      setRole('Staff');
      setSignedIn(true);
      localStorage.setItem('ck_scan_id', found.id);
      supabase.from('staff').update({ last_seen: new Date().toISOString() }).eq('id', found.id).then(() => {});
      localStorage.setItem('ck_role', 'Staff');
      localStorage.setItem('ck_signed_in', 'true');
      localStorage.setItem('ck_user_email', modalRole === 'Admin' ? adminEmail.trim().toLowerCase() : (staffList.find(s => s.id === scanId)?.email || ''));
      setLoginModal(false);
      setModalCred('');
      logAudit('PHONE_LOGIN', `${found.name} (${found.id})`, 'Staff');
      playChime();
      notify(`Logged in as ${found.name}`);
    }
  };

  const handleSignOut = () => {
    const sid = localStorage.getItem('ck_scan_id');
    if (sid) supabase.from('staff').update({ last_seen: null }).eq('id', sid).then(() => {});
    setRole('Staff');
    setSignedIn(false);
    setScanId('');
    localStorage.removeItem('ck_role');
    localStorage.removeItem('ck_signed_in');
    localStorage.removeItem('ck_scan_id');
    setTab('dashboard');
    logAudit('SIGN_OUT', 'User signed out');
    notify('Signed out');
  };

  const updateMyEmail = async () => {
    if (!scanId) return notify('Sign in with your Staff ID first');
    const emailClean = myEmail.trim().toLowerCase();
    if (!emailClean || !emailClean.includes('@')) return notify('Enter a valid email address');
    if (staffList.some(s => s.id !== scanId && s.email && s.email.toLowerCase() === emailClean)) {
      return notify('Email already registered to another staff member');
    }
    await supabase.from('staff').update({ email: emailClean }).eq('id', scanId);
    logAudit('STAFF_EMAIL_UPDATE', `${scanId} updated email to ${emailClean}`, 'Staff');
    notify('Your email has been saved!');
    setMyEmail('');
    syncData();
  };

  const handleSelfRegister = async () => {
    if (!isOnOfficeNetwork()) {
      if (churchLat && churchLng && navigator.geolocation) {
        const ok = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const dist = getDistanceMeters(pos.coords.latitude, pos.coords.longitude, Number(churchLat), Number(churchLng));
              if (dist <= Number(churchRadius)) resolve(true);
              else { notify(`Outside Church Location (${Math.round(dist)}m away)`); resolve(false); }
            },
            () => { notify('Turn on Phone Location (GPS) or connect to Church Wi-Fi'); resolve(false); }
          );
        });
        if (!ok) return;
      } else {
        return;
      }
    }
    if (!regForm.name || !regForm.phone || !regForm.email) return notify('Name, Phone, and Email are required');
    const emailClean = regForm.email.trim().toLowerCase();
    if (staffList.some(s => s.email && s.email.toLowerCase() === emailClean)) return notify('Email already registered to another staff member');
    const id = 'CK-' + String(staffList.length + 1).padStart(3, '0');
    const record = { id, name: regForm.name, dept: regForm.dept || 'General', title: regForm.title || 'Staff', phone: regForm.phone, email: emailClean, photo: regForm.photo || '', status: 'Active' };
    await supabase.from('staff').insert([record]);
    setScanId(id);
    setShowSelfReg(false);
    setRegForm({ name: '', dept: '', title: '', phone: '', email: '', photo: '' });
    logAudit('SELF_REGISTER', `${record.name} (${id}) registered via phone`);
    notify(`Registered! Your Staff ID is ${id}`);
    syncData();
  };

  const handleScan = async (type) => {
    if (!isOnOfficeNetwork()) {
      if (churchLat && churchLng && navigator.geolocation) {
        const ok = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const dist = getDistanceMeters(pos.coords.latitude, pos.coords.longitude, Number(churchLat), Number(churchLng));
              if (dist <= Number(churchRadius)) resolve(true);
              else { notify(`Outside Church Location (${Math.round(dist)}m away)`); resolve(false); }
            },
            () => { notify('Turn on Phone Location (GPS) or connect to Church Wi-Fi'); resolve(false); }
          );
        });
        if (!ok) return;
      } else {
        return;
      }
    }
    const id = scanId.trim().toUpperCase();
    const staff = staffList.find(s => s.id === id);
    if (!staff) return notify(`Invalid Staff ID: ${id}`);
    if (staff.status !== 'Active') return notify(`Account Inactive: ${staff.name}`);

    const timeStr = new Date().toTimeString().slice(0, 5);
    const existing = attendance.find(a => a.staff_id === id && a.date === todayStr);

    if (type === 'IN') {
      if (existing) return notify(`Duplicate Clock-In blocked for ${staff.name}`);
      const [wh, wm] = workStart.split(':').map(Number);
      const [ch, cm] = timeStr.split(':').map(Number);
      const status = (ch * 60 + cm) > (wh * 60 + wm + Number(graceMins)) ? 'Late' : 'Present';
      await supabase.from('attendance').insert([{
        staff_id: staff.id, name: staff.name, dept: staff.dept,
        date: todayStr, in_time: timeStr, out_time: '-', status, face_photo: facePhoto
      }]);
      setFacePhoto(null);
      logAudit('CLOCK_IN', `${staff.name} (${staff.id}) at ${timeStr} [${status}]`);
      notify(`Clocked In: ${staff.name} (${status})`);
    } else {
      if (!existing) return notify(`No Clock-In found today for ${staff.name}`);
      if (existing.out_time !== '-') return notify(`Already Clocked Out: ${staff.name}`);
      await supabase.from('attendance').update({ out_time: timeStr }).eq('staff_id', staff.id).eq('date', todayStr);
      logAudit('CLOCK_OUT', `${staff.name} (${staff.id}) at ${timeStr}`);
      notify(`Clocked Out: ${staff.name}`);
    }
    syncData();
  };

  const startCamera = async (facingMode) => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
      streamRef.current = stream;
      setCamActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
        if (facingMode === 'environment' && 'BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13'] });
          const timer = setInterval(async () => {
            if (!streamRef.current || !videoRef.current) return clearInterval(timer); clearInterval(heartbeat);
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0) {
                setScanId(codes[0].rawValue);
                notify('QR/Barcode Detected: ' + codes[0].rawValue);
                stopCamera();
                clearInterval(timer); clearInterval(heartbeat);
              }
            } catch {}
          }, 400);
        }
      }, 100);
    } catch {
      notify('Camera access denied or unavailable');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCamActive(false);
  };

  const [faceModelsLoaded, setFaceModelsLoaded] = useState(false);

  const loadFaceModels = async () => {
    if (faceModelsLoaded) return true;
    try {
      const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]);
      setFaceModelsLoaded(true);
      return true;
    } catch {
      return false;
    }
  };

  const captureFace = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    ctx.drawImage(videoRef.current, 0, 0, 320, 240);
    const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.5);

    const staff = staffList.find(s => s.id === scanId.trim().toUpperCase());
    if (staff && staff.photo) {
      notify('Verifying face against profile picture...');
      const loaded = await loadFaceModels();
      if (loaded) {
        const opts = new faceapi.TinyFaceDetectorOptions();
        const liveDet = await faceapi.detectSingleFace(canvasRef.current, opts).withFaceLandmarks().withFaceDescriptor();
        if (!liveDet) return notify('No face detected in camera. Try again.');
        const img = new Image();
        img.src = staff.photo;
        await new Promise(r => { img.onload = r; img.onerror = r; });
        const refDet = await faceapi.detectSingleFace(img, opts).withFaceLandmarks().withFaceDescriptor();
        if (refDet) {
          const dist = faceapi.euclideanDistance(liveDet.descriptor, refDet.descriptor);
          if (dist >= 0.6) {
            logAudit('FACE_MISMATCH', `Face mismatch for ${staff.id} (dist: ${dist.toFixed(2)})`);
            return notify('❌ Face does NOT match staff profile picture!');
          }
        }
      }
    }

    setFacePhoto(dataUrl);
    logAudit('FACE_CAPTURE', `Face verified & captured for ${scanId || 'Staff'}`);
    notify('✅ Face verified! Click Clock In or Clock Out.');
  };

  const handleAddStaffManual = async () => {
    if (!newStaff.name.trim()) return notify('Full Name is required');
    const emailClean = (newStaff.email || '').trim().toLowerCase();
    if (emailClean && staffList.some(s => s.email && s.email.toLowerCase() === emailClean)) return notify('Email already registered to another staff member');
    const id = 'CK-' + String(staffList.length + 1).padStart(3, '0');
    const record = {
      id,
      name: newStaff.name.trim(),
      dept: newStaff.dept.trim() || 'General',
      title: newStaff.title.trim() || 'Staff',
      phone: newStaff.phone?.trim() || '',
      email: emailClean,
      photo: newStaff.photo || '',
      status: 'Active'
    };
    await supabase.from('staff').insert([record]);
    setNewStaff({ name: '', dept: '', title: '', phone: '', email: '', photo: '' });
    logAudit('STAFF_ADD', `Manually added ${record.name} (${id})`, 'Admin');
    notify(`Added ${record.name} (${id})`);
    syncData();
  };

  const saveEditStaff = async () => {
    if (!editStaff) return;
    const newId = editStaff.id.trim().toUpperCase();
    await supabase.from('staff').update({
      id: newId,
      name: editStaff.name,
      dept: editStaff.dept,
      title: editStaff.title,
      phone: editStaff.phone,
      email: (editStaff.email || '').trim().toLowerCase(),
      photo: editStaff.photo || '',
      status: editStaff.status
    }).eq('id', editStaff.originalId);
    if (newId !== editStaff.originalId) {
      await supabase.from('attendance').update({ staff_id: newId, name: editStaff.name, dept: editStaff.dept }).eq('staff_id', editStaff.originalId);
    }
    logAudit('STAFF_EDIT', `Updated ${editStaff.name} (${newId})`, 'Admin');
    notify(`Updated ${editStaff.name}`);
    setEditStaff(null);
    syncData();
  };

  const addManualAttendance = async () => {
    const id = manualAtt.staffId || (staffList[0]?.id || '');
    const staff = staffList.find(s => s.id === id);
    if (!staff) return notify('Select a staff member');
    if (!manualAtt.date) return notify('Select a date');
    await supabase.from('attendance').insert([{
      staff_id: staff.id,
      name: staff.name,
      dept: staff.dept,
      date: manualAtt.date,
      in_time: manualAtt.inTime || '08:00',
      out_time: manualAtt.outTime || '-',
      status: manualAtt.status
    }]);
    logAudit('MANUAL_ATTENDANCE', `Added ${staff.name} (${manualAtt.date})`, 'Admin');
    notify(`Added attendance for ${staff.name} on ${manualAtt.date}`);
    syncData();
  };

  const deleteAttendanceRecord = async (id) => {
    if (!window.confirm('Delete this attendance record?')) return;
    await supabase.from('attendance').delete().eq('id', id);
    logAudit('ATTENDANCE_DELETE', `Deleted attendance record ${id}`, 'Admin');
    notify('Attendance record deleted');
    syncData();
  };

  const clearAllAttendance = async () => {
    if (!window.confirm('Clear ALL attendance records? This cannot be undone.')) return;
    await supabase.from('attendance').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    logAudit('ATTENDANCE_CLEAR', 'Cleared all attendance records', 'Admin');
    notify('All attendance records cleared');
    syncData();
  };

  const clearVisitors = async () => {
    if (!window.confirm('Clear ALL site visitor logs?')) return;
    await supabase.from('visitors').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    logAudit('VISITORS_CLEAR', 'Cleared all visitor logs', 'Admin');
    notify('Visitor logs cleared');
    syncData();
  };

  const deleteStaff = async (id, name) => {
    if (!window.confirm(`Delete ${name} (${id})?`)) return;
    await supabase.from('attendance').delete().eq('staff_id', id);
    await supabase.from('staff').delete().eq('id', id);
    logAudit('STAFF_DELETE', `Deleted ${name} (${id})`, 'Admin');
    notify(`Deleted ${name}`);
    syncData();
  };

  const exportCSV = () => {
    const rows = [['Date', 'Staff ID', 'Name', 'Department', 'Clock In', 'Clock Out', 'Status']];
    attendance.forEach(a => rows.push([a.date, a.staff_id, a.name, a.dept, a.in_time, a.out_time, a.status]));
    const csv = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `ChristKingdom_Attendance_${todayStr}.csv`;
    a.click();
    logAudit('EXPORT_CSV', `Exported ${attendance.length} records`);
    notify('CSV exported');
  };

  const askAi = () => {
    if (!aiInput.trim()) return;
    const q = aiInput.trim();
    setAiInput('');
    const cmd = q.toLowerCase();
    const todayRecs = attendance.filter(a => a.date === todayStr);
    let reply = '';
    if (cmd.includes('late')) {
      const lates = todayRecs.filter(a => a.status === 'Late');
      reply = lates.length ? 'Late today: ' + lates.map(l => `${l.name} (${l.in_time})`).join(', ') : 'No late arrivals today.';
    } else if (cmd.includes('absent')) {
      const presentIds = new Set(todayRecs.map(a => a.staff_id));
      const abs = staffList.filter(s => s.status === 'Active' && !presentIds.has(s.id));
      reply = abs.length ? 'Absent today: ' + abs.map(s => s.name).join(', ') : 'All active staff are present!';
    } else if (cmd.includes('summary') || cmd.includes('status')) {
      const active = staffList.filter(s => s.status === 'Active').length;
      reply = `Today: ${todayRecs.length}/${active} present, ${todayRecs.filter(a => a.status === 'Late').length} late.`;
    } else if (cmd.includes('network') || cmd.includes('ip')) {
      reply = `Current IP: ${currentIp || 'Detecting...'} | Approved Office IP: ${approvedIp || 'None'}`;
    } else if (cmd.includes('export') || cmd.includes('csv')) {
      if (role !== 'Admin') reply = 'Admin PIN required to export CSV.';
      else { exportCSV(); reply = 'CSV exported!'; }
    } else {
      reply = 'Try: "summary", "who is late", "who is absent", "check network", or "export csv".';
    }
    setAiChat(prev => [...prev, { from: 'You', text: q }, { from: 'AI', text: reply }]);
  };

  const activeCount = staffList.filter(s => s.status === 'Active').length;
  const todayRecs = attendance.filter(a => a.date === todayStr);
  const lateCount = todayRecs.filter(a => a.status === 'Late').length;
  const filteredRep = attendance.filter(a => repFilter === 'ALL' ? true : repFilter === 'MISSING_OUT' ? a.out_time === '-' : a.status === repFilter);

  if (!signedIn) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div className="card" style={{ width: '100%', maxWidth: 420, border: '2px solid var(--gold-500)', textAlign: 'center' }}>
          <img src="/logo.png" alt="Throne of Grace Logo" style={{ width: 84, height: 84, borderRadius: '50%', border: '2px solid var(--gold-400)', background: '#fff', marginBottom: 12 }} />
          <h1 style={{ fontSize: '1.35rem', color: 'var(--gold-400)', marginBottom: 4 }}>ChristKingdom StaffTracker</h1>
          <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: 18 }}>The Blessed Jesus Christ Kingdom Mission &bull; Throne of Grace</p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
            <select value={modalRole} onChange={e => setModalRole(e.target.value)}>
              <option value="Staff">Staff Member</option>
              <option value="Admin">Administrator</option>
            </select>
            {modalRole === 'Admin' && (
              <input
                type="email"
                value={adminEmail}
                onChange={e => setAdminEmail(e.target.value)}
                placeholder="Enter Admin Gmail (e.g. name@gmail.com)"
              />
            )}
            <input
              type={modalRole === 'Admin' ? 'password' : 'text'}
              value={modalCred}
              onChange={e => setModalCred(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleLoginSubmit()}
              placeholder={modalRole === 'Admin' ? 'Enter Admin PIN' : 'Enter Staff ID, Email, or Phone'}
            />
            <button className="gold" onClick={handleLoginSubmit}>🔐 Sign In</button>
            <button className="sky" onClick={() => setShowSelfReg(!showSelfReg)}>➕ New Staff? Register on Phone</button>
            <button className="gold" style={{ background: 'rgba(245, 158, 11, 0.16)', color: 'var(--gold-400)', border: '1px solid var(--gold-500)' }} onClick={handleInstallApp}>📲 Install App on Phone</button>
          </div>

          {showSelfReg && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
              <input placeholder="Full Name" value={regForm.name} onChange={e => setRegForm({ ...regForm, name: e.target.value })} />
              <input placeholder="Department" value={regForm.dept} onChange={e => setRegForm({ ...regForm, dept: e.target.value })} />
              <input placeholder="Job Title" value={regForm.title} onChange={e => setRegForm({ ...regForm, title: e.target.value })} />
              <input placeholder="Phone Number" value={regForm.phone} onChange={e => setRegForm({ ...regForm, phone: e.target.value })} />
              <input type="email" placeholder="Email Address" value={regForm.email} onChange={e => setRegForm({ ...regForm, email: e.target.value })} />
              <input type="file" accept="image/*" title="Profile Photo" onChange={e => readPhotoFile(e.target.files[0], p => setRegForm({ ...regForm, photo: p }))} />
              <button className="gold" onClick={handleSelfRegister}>Complete Registration</button>
            </div>
          )}

          <p style={{ fontSize: '0.75rem', color: 'var(--muted)', marginTop: 16 }}>
            📍 Turn on Phone Location (GPS) or connect to Church Wi-Fi • {approvedIp ? (approvedIp.split(',').map(s => s.trim()).includes(currentIp) ? '✅ Wi-Fi Verified' : `IP: ${currentIp || '...'}`) : 'Ready'}
          </p>
        </div>
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header>
        <div className="brand">
          <img src="/logo.png" alt="Throne of Grace Logo" />
          <div>
            <h1>ChristKingdom StaffTracker</h1>
            <p>The Blessed Jesus Christ Kingdom Mission &bull; Throne of Grace</p>
          </div>
        </div>
        <div className="header-right">
          <span className="apn-badge">
            {approvedIp ? (approvedIp.split(',').map(s => s.trim()).includes(currentIp) ? 'Office Wi-Fi: Verified' : 'Outside Office Network') : 'Office Network'}
          </span>
          <button className="sky" style={{ padding: '6px 10px', fontSize: '0.75rem' }} onClick={handleInstallApp}>📲 Install App</button>
          <span className="pill active">{role}</span>
          {!signedIn ? (
            <button className="gold" onClick={() => setLoginModal(true)}>🔐 Login</button>
          ) : (
            <button className="crimson" onClick={handleSignOut}>🚪 Sign Out</button>
          )}
        </div>
      </header>

      <nav>
        <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}>Dashboard</button>
        <button className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}>QR / Clock-In</button>
        <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>👤 My Profile</button>
        {role === 'Admin' && (
          <>
            <button className={tab === 'staff' ? 'active' : ''} onClick={() => setTab('staff')}>Staff Directory</button>
            <button className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}>Reports &amp; CSV</button>
            <button className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}>⚙️ Settings</button>
          </>
        )}
      </nav>

      <main>
        {tab === 'dashboard' && (
          <>
            <div className="grid-4">
              <div className="card"><div className="stat-label">Total Active Staff</div><div className="stat-val">{activeCount}</div></div>
              <div className="card"><div className="stat-label">Present Today</div><div className="stat-val green">{todayRecs.length}</div></div>
              <div className="card"><div className="stat-label">Late Arrivals</div><div className="stat-val">{lateCount}</div></div>
              <div className="card"><div className="stat-label">Absent Today</div><div className="stat-val red">{Math.max(0, activeCount - todayRecs.length)}</div></div>
            </div>
            {role === 'Admin' && (
              <div className="card">
                <div className="section-title"><span>📡 Live Staff Presence (Church Wi-Fi / GPS)</span></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {staffList.map(s => {
                    const isOnline = Boolean(s.last_seen);
                    return (
                      <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 999, background: 'rgba(16,20,51,0.7)', border: `1px solid ${isOnline ? '#22C55E' : 'var(--border-subtle)'}` }}>
                        <span>{isOnline ? '🟢' : '⚫'}</span>
                        <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{s.name}</span>
                        <span style={{ fontSize: '0.72rem', color: isOnline ? '#4ADE80' : 'var(--muted)' }}>{isOnline ? 'Online' : 'Offline'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="card">
              <div className="section-title">
                <span>Today's Live Attendance Feed</span>
                <button className="gold" onClick={() => setTab('attendance')}>+ Quick Clock-In</button>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead><tr><th>Photo</th><th>Staff ID</th><th>Name</th><th>Department</th><th>Clock In</th><th>Clock Out</th><th>Status</th>{role === 'Admin' && <th>Action</th>}</tr></thead>
                  <tbody>
                    {todayRecs.map((a, i) => (
                      <tr key={i}>
                        <td>{a.face_photo ? <img src={a.face_photo} alt="face" style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--gold-400)' }} /> : '👤'}</td>
                        <td>{a.staff_id}</td><td>{a.name}</td><td>{a.dept}</td><td>{a.in_time}</td><td>{a.out_time}</td>
                        <td><span className={`pill ${a.status?.toLowerCase()}`}>{a.status}</span></td>
                        {role === 'Admin' && <td><button className="crimson" style={{ padding: '4px 8px', fontSize: '0.72rem' }} onClick={() => deleteAttendanceRecord(a.id)}>🗑️</button></td>}
                      </tr>
                    ))}
                    {todayRecs.length === 0 && <tr><td colSpan="7" style={{ color: 'var(--muted)' }}>No attendance recorded today.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === 'attendance' && (
          <>
            {role === 'Staff' && scanId && (
              <div className="card">
                <div className="section-title"><span>👤 My Profile ({scanId})</span></div>
                <div className="form-row">
                  <input type="email" placeholder="Enter your email address" value={myEmail} onChange={e => setMyEmail(e.target.value)} />
                  <button className="gold" onClick={updateMyEmail}>Save Email</button>
                  <input type="file" accept="image/*" title="Upload Profile Picture" onChange={e => {
                    readPhotoFile(e.target.files[0], async (p) => {
                      await supabase.from('staff').update({ photo: p }).eq('id', scanId);
                      logAudit('STAFF_PHOTO_UPDATE', `${scanId} updated profile photo`, 'Staff');
                      notify('Profile picture updated!');
                      syncData();
                    });
                  }} />
                </div>
              </div>
            )}
            <div className="card">
              <div className="section-title"><span>Staff Phone Self-Registration</span></div>
              <button className="sky" onClick={() => setShowSelfReg(!showSelfReg)}>➕ New Staff? Register on Your Phone</button>
              {showSelfReg && (
                <div className="form-row" style={{ marginTop: 12 }}>
                  <input placeholder="Full Name" value={regForm.name} onChange={e => setRegForm({ ...regForm, name: e.target.value })} />
                  <input placeholder="Department" value={regForm.dept} onChange={e => setRegForm({ ...regForm, dept: e.target.value })} />
                  <input placeholder="Job Title" value={regForm.title} onChange={e => setRegForm({ ...regForm, title: e.target.value })} />
                  <input placeholder="Phone Number" value={regForm.phone} onChange={e => setRegForm({ ...regForm, phone: e.target.value })} />
              <input type="email" placeholder="Email Address" value={regForm.email} onChange={e => setRegForm({ ...regForm, email: e.target.value })} />
              <input type="file" accept="image/*" title="Profile Photo" onChange={e => readPhotoFile(e.target.files[0], p => setRegForm({ ...regForm, photo: p }))} />
                  <button className="gold" onClick={handleSelfRegister}>Complete Registration</button>
                </div>
              )}
            </div>
            <div className="card">
              <div className="section-title">
                <span>QR / Phone Camera &amp; Face Capture Station</span>
                <button className="sky" style={{ fontSize: '0.78rem' }} onClick={() => { setScanId(''); notify('Select your colleague below, capture their face, and tap Clock In / Out'); }}>🤝 Help a Colleague Clock In/Out</button>
              </div>
              <div className="form-row">
                <select value={scanId} onChange={e => setScanId(e.target.value)} title="Select Staff (for colleague phone)">
                  <option value="">-- Select Staff (Colleague Phone) --</option>
                  {staffList.filter(s => s.status === 'Active').map(s => (
                    <option key={s.id} value={s.id}>{s.id} - {s.name}</option>
                  ))}
                </select>
                <input placeholder="Or Enter/Scan Staff ID (e.g. CK-001)" value={scanId} onChange={e => setScanId(e.target.value)} />
                <button className="gold" onClick={() => handleScan('IN')}>Clock In</button>
                <button className="sky" onClick={() => handleScan('OUT')}>Clock Out</button>
              </div>
              <div className="form-row">
                <button className="sky" onClick={() => startCamera('environment')}>📷 Scan QR (Phone Camera)</button>
                <button className="gold" onClick={() => startCamera('user')}>🤳 Face Capture (Front Camera)</button>
                {camActive && <button className="crimson" onClick={stopCamera}>⏹ Stop Camera</button>}
              </div>
              {camActive && (
                <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
                  <video ref={videoRef} autoPlay playsInline style={{ width: '100%', maxWidth: 360, borderRadius: 10, border: '2px solid var(--gold-500)' }} />
                  <button className="gold" onClick={captureFace}>📸 Capture Face &amp; Verify</button>
                </div>
              )}
              <canvas ref={canvasRef} width="320" height="240" style={{ display: 'none' }} />
              {facePhoto && <img src={facePhoto} alt="Captured" style={{ marginTop: 10, width: 120, borderRadius: 10, border: '2px solid var(--sky)' }} />}
            </div>
          </>
        )}

        {tab === 'staff' && role === 'Admin' && (
          <>
          <div className="card">
            <div className="section-title"><span>➕ Add Staff Manually</span></div>
            <div className="form-row">
              <input placeholder="Full Name" value={newStaff.name} onChange={e => setNewStaff({ ...newStaff, name: e.target.value })} />
              <input placeholder="Department" value={newStaff.dept} onChange={e => setNewStaff({ ...newStaff, dept: e.target.value })} />
              <input placeholder="Job Title" value={newStaff.title} onChange={e => setNewStaff({ ...newStaff, title: e.target.value })} />
              <input placeholder="Phone Number" value={newStaff.phone || ''} onChange={e => setNewStaff({ ...newStaff, phone: e.target.value })} />
              <input type="email" placeholder="Email Address" value={newStaff.email || ''} onChange={e => setNewStaff({ ...newStaff, email: e.target.value })} />
              <input type="file" accept="image/*" title="Profile Photo" onChange={e => readPhotoFile(e.target.files[0], p => setNewStaff({ ...newStaff, photo: p }))} />
              <button className="gold" onClick={handleAddStaffManual}>➕ Add Staff</button>
            </div>
          </div>
          <div className="card">
            <div className="section-title">
              <span>Staff Directory</span>
              <input placeholder="Search name or ID..." value={staffSearch} onChange={e => setStaffSearch(e.target.value)} style={{ maxWidth: 220 }} />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Photo</th><th>ID</th><th>Name</th><th>Department</th><th>Title</th><th>Phone</th><th>Email</th><th>Status</th><th>Badge</th></tr></thead>
                <tbody>
                  {staffList.filter(s => s.name.toLowerCase().includes(staffSearch.toLowerCase()) || s.id.toLowerCase().includes(staffSearch.toLowerCase())).map(s => (
                    <tr key={s.id}>
                      <td>{s.photo ? <img src={s.photo} alt={s.name} style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--gold-400)" }} /> : "👤"}</td><td>{s.id}</td><td>{s.name}</td><td>{s.dept}</td><td>{s.title}</td><td>{s.phone || '-'}</td><td>{s.email || '-'}</td>
                      <td><span className={`pill ${s.status?.toLowerCase()}`}>{s.status}</span></td>
                      <td style={{ display: 'flex', gap: 6 }}><button className="gold" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => setEditStaff({ ...s, originalId: s.id })}>✏️ Edit</button><button className="sky" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => setIdCardStaff(s)}>🪪 ID Card</button><button className="crimson" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => deleteStaff(s.id, s.name)}>🗑️ Delete</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}

        {tab === 'reports' && role === 'Admin' && (
          <>
          <div className="card">
            <div className="section-title"><span>📅 Add Staff Attendance (Today &amp; Previous Days)</span></div>
            <div className="form-row">
              <select value={manualAtt.staffId} onChange={e => setManualAtt({ ...manualAtt, staffId: e.target.value })}>
                <option value="">Select Staff...</option>
                {staffList.map(s => <option key={s.id} value={s.id}>{s.id} - {s.name}</option>)}
              </select>
              <input type="date" value={manualAtt.date} onChange={e => setManualAtt({ ...manualAtt, date: e.target.value })} />
              <input type="time" value={manualAtt.inTime} onChange={e => setManualAtt({ ...manualAtt, inTime: e.target.value })} title="Clock In" />
              <input type="time" value={manualAtt.outTime} onChange={e => setManualAtt({ ...manualAtt, outTime: e.target.value })} title="Clock Out" />
              <select value={manualAtt.status} onChange={e => setManualAtt({ ...manualAtt, status: e.target.value })}>
                <option value="Present">Present</option>
                <option value="Late">Late</option>
              </select>
              <button className="gold" onClick={addManualAttendance}>➕ Add Attendance</button>
            </div>
          </div>
          <div className="card">
            <div className="section-title">
              <span>Attendance Reports &amp; CSV Export</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <select value={repFilter} onChange={e => setRepFilter(e.target.value)}>
                  <option value="ALL">All Statuses</option>
                  <option value="Present">Present Only</option>
                  <option value="Late">Late Only</option>
                  <option value="MISSING_OUT">Missing Clock-Out</option>
                </select>
                <button className="gold" onClick={exportCSV}>⬇ Export CSV</button>
                <button className="crimson" onClick={clearAllAttendance}>🧹 Clear All</button>
              </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Photo</th><th>Date</th><th>Staff ID</th><th>Name</th><th>Department</th><th>Clock In</th><th>Clock Out</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {filteredRep.map((a, i) => (
                    <tr key={i}>
                      <td>{a.face_photo ? <img src={a.face_photo} alt="face" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover' }} /> : '👤'}</td>
                      <td>{a.date}</td><td>{a.staff_id}</td><td>{a.name}</td><td>{a.dept}</td><td>{a.in_time}</td><td>{a.out_time}</td>
                      <td><span className={`pill ${a.status?.toLowerCase()}`}>{a.status}</span></td>
                      <td><button className="crimson" style={{ padding: '4px 8px', fontSize: '0.72rem' }} onClick={() => deleteAttendanceRecord(a.id)}>🗑️</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}

        {tab === 'admin' && role === 'Admin' && (
          <>
          <div className="card">
            <div className="section-title"><span>Shift &amp; Grace Period Rules</span></div>
            <div className="form-row">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Work Start:
                <input type="time" value={workStart} onChange={e => { setWorkStart(e.target.value); localStorage.setItem('ck_work_start', e.target.value); }} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Clock Out:
                <input type="time" value={workEnd} onChange={e => { setWorkEnd(e.target.value); localStorage.setItem('ck_work_end', e.target.value); }} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Grace Period (mins):
                <input type="number" min="0" max="120" value={graceMins} onChange={e => { setGraceMins(Number(e.target.value)); localStorage.setItem('ck_grace_mins', e.target.value); }} style={{ maxWidth: 90 }} />
              </label>
              <button className="gold" onClick={() => { logAudit('RULES_UPDATE', `Start: ${workStart}, Grace: ${graceMins}m`); notify('Shift & Grace Period saved'); }}>Save Rules</button>
            </div>
            <div className="form-row" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <input value={approvedIp} onChange={e => setApprovedIp(e.target.value)} placeholder="Church Wi-Fi Public IPs (comma-separated for 4G & 5G)" />
              <button className="sky" onClick={() => { localStorage.setItem('ck_office_ip', approvedIp); logAudit('WIFI_LOCK', `Set Church Wi-Fi IP to ${approvedIp}`); notify('Church Wi-Fi IP saved'); }}>🔒 Save Church Wi-Fi IP</button>
              <button className="gold" onClick={() => { if (!currentIp) return notify('Detecting IP...'); setApprovedIp(currentIp); localStorage.setItem('ck_office_ip', currentIp); logAudit('WIFI_LOCK', `Updated Church Wi-Fi IP to ${currentIp}`); notify(`Church Wi-Fi IP updated to ${currentIp}`); }}>📍 Use Current IP ({currentIp || "..."})</button>
            </div>
            <div className="form-row" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <button className="gold" onClick={setCurrentAsChurchLocation}>📍 Set Current Location as Church GPS</button>
              <input type="number" value={churchRadius} onChange={e => { setChurchRadius(Number(e.target.value)); localStorage.setItem('ck_church_radius', e.target.value); }} placeholder="Radius (m)" style={{ maxWidth: 110 }} />
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)', alignSelf: 'center' }}>
                {churchLat ? `Saved: ${churchLat}, ${churchLng} (${churchRadius}m)` : 'No Church GPS saved yet'}
              </span>
            </div>
          </div>
          <div className="card">
            <div className="section-title"><span>🌍 Site Visitors &amp; Locations</span><button className="crimson" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={clearVisitors}>🧹 Clear Logs</button></div>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Time</th><th>Email / Gmail</th><th>IP Address</th><th>Location</th><th>Device</th></tr></thead>
                <tbody>
                  {visitors.map((v, i) => (
                    <tr key={i}>
                      <td>{new Date(v.visited_at).toLocaleString()}</td>
                      <td>{v.email || 'Guest'}</td>
                      <td>{v.ip}</td>
                      <td>{[v.city, v.region, v.country].filter(Boolean).join(', ')}</td>
                      <td>{v.device}</td>
                    </tr>
                  ))}
                  {visitors.length === 0 && <tr><td colSpan="5" style={{ color: 'var(--muted)' }}>No visitor logs yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <div className="section-title"><span>System Audit Trail</span></div>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead>
                <tbody>
                  {auditLogs.map((l, i) => (
                    <tr key={i}><td>{l.time}</td><td>{l.actor}</td><td><b>{l.action}</b></td><td>{l.details}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
        )}
        {tab === 'profile' && (() => {
          const me = role === 'Admin' ? { id: 'ADMIN', ...adminProfile, email: adminProfile.email || localStorage.getItem('ck_user_email') || '' } : (staffList.find(s => s.id === scanId) || { id: 'GUEST', name: 'Staff Member', dept: 'General', title: 'Staff', phone: '', email: '', photo: '' });
          const presentIds = new Set(todayRecs.map(a => a.staff_id));
          const notSignedIn = staffList.filter(s => s.status === 'Active' && !presentIds.has(s.id));
          return (
            <>
              <div className="card">
                <div className="section-title"><span>👤 My Profile ({me.id})</span></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', marginBottom: 14 }}>
                  <img src={me.photo || '/logo.png'} alt={me.name} style={{ width: 76, height: 76, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--gold-400)', background: '#fff' }} />
                  <div>
                    <h2 style={{ color: 'var(--gold-400)', fontSize: '1.15rem' }}>{me.name}</h2>
                    <p style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>{me.title} &bull; {me.dept}</p>
                    <p style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>Email: {me.email || 'Not set'} | Phone: {me.phone || 'Not set'}</p>
                  </div>
                </div>
                {me.id === 'ADMIN' ? (
                  <div className="form-row">
                    <input placeholder="Admin Name" value={adminProfile.name} onChange={e => setAdminProfile({ ...adminProfile, name: e.target.value })} />
                    <input type="email" placeholder="Admin Email" value={adminProfile.email} onChange={e => setAdminProfile({ ...adminProfile, email: e.target.value })} />
                    <button className="gold" onClick={() => { localStorage.setItem('ck_admin_profile', JSON.stringify(adminProfile)); notify('Admin profile saved!'); }}>Save Profile</button>
                    <input type="file" accept="image/*" title="Update Admin Photo" onChange={e => {
                      readPhotoFile(e.target.files[0], (p) => {
                        const updated = { ...adminProfile, photo: p };
                        setAdminProfile(updated);
                        localStorage.setItem('ck_admin_profile', JSON.stringify(updated));
                        notify('Admin profile picture updated!');
                      });
                    }} />
                  </div>
                ) : me.id !== 'GUEST' && (
                  <div className="form-row">
                    <input type="email" placeholder="Update Email" value={myEmail} onChange={e => setMyEmail(e.target.value)} />
                    <button className="gold" onClick={updateMyEmail}>Save Email</button>
                    <input type="file" accept="image/*" title="Update Profile Picture" onChange={e => {
                      readPhotoFile(e.target.files[0], async (p) => {
                        await supabase.from('staff').update({ photo: p }).eq('id', me.id);
                        logAudit('STAFF_PHOTO_UPDATE', `${me.id} updated profile photo`, role);
                        notify('Profile picture updated!');
                        syncData();
                      });
                    }} />
                  </div>
                )}
              </div>

              <div className="card">
                <div className="section-title"><span>📢 Remind Colleague to Sign In</span></div>
                {notSignedIn.length === 0 ? (
                  <p style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>All active staff have signed in today!</p>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {notSignedIn.map(s => (
                      <a
                        key={s.id}
                        href={`https://wa.me/${(s.phone || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello ${s.name}, friendly reminder to clock in on ChristKingdom StaffTracker: https://christkingdom-stafftracker.vercel.app/`)}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: 'none' }}
                      >
                        <button className="sky" style={{ fontSize: '0.78rem' }}>📲 Remind {s.name}</button>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </>
          );
        })()}
      </main>

      <footer>ChristKingdom StaffTracker React PWA &bull; The Blessed Jesus Christ Kingdom Mission (Throne of Grace)</footer>

      {toast && <div className="toast">{toast}</div>}

      {role === 'Admin' && (
      <button onClick={() => setAiOpen(!aiOpen)} className="gold" style={{ position: 'fixed', bottom: 20, left: 20, zIndex: 98, borderRadius: 999 }}>
        🤖 AI Agent
      </button>

      )}
      {role === 'Admin' && aiOpen && (
        <div style={{ position: 'fixed', bottom: 70, left: 20, width: 320, maxWidth: 'calc(100vw - 40px)', background: 'var(--navy-900)', border: '2px solid var(--gold-500)', borderRadius: 14, padding: 12, zIndex: 98, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--gold-400)', fontWeight: 700 }}>
            <span>🤖 ChristKingdom AI Agent</span>
            <button className="crimson" style={{ padding: '2px 8px' }} onClick={() => setAiOpen(false)}>✕</button>
          </div>
          <div style={{ height: 180, overflowY: 'auto', background: 'var(--navy-800)', borderRadius: 8, padding: 8, fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {aiChat.map((m, i) => <div key={i} style={{ color: m.from === 'AI' ? 'var(--gold-400)' : '#fff' }}><b>{m.from}:</b> {m.text}</div>)}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={aiInput} onChange={e => setAiInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && askAi()} placeholder="Ask AI agent..." style={{ flex: 1 }} />
            <button className="gold" onClick={askAi}>Send</button>
          </div>
        </div>
      )}

      {loginModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(16,20,51,0.85)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: '100%', maxWidth: 360, border: '2px solid var(--gold-500)' }}>
            <div className="section-title">
              <span>🔐 Sign In</span>
              <button className="crimson" style={{ padding: '2px 8px' }} onClick={() => setLoginModal(false)}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select value={modalRole} onChange={e => setModalRole(e.target.value)}>
                <option value="Staff">Staff Member</option>
                <option value="Admin">Administrator</option>
              </select>
              <input value={modalCred} onChange={e => setModalCred(e.target.value)} placeholder="Staff ID / Phone (or PIN for Admin)" />
              <button className="gold" onClick={handleLoginSubmit}>Sign In</button>
            </div>
          </div>
        </div>
      )}
      {idCardStaff && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(16,20,51,0.88)', zIndex: 210, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: '100%', maxWidth: 340, border: '2px solid var(--gold-400)', textAlign: 'center', background: '#101433' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="crimson" style={{ padding: '2px 8px' }} onClick={() => setIdCardStaff(null)}>✕</button>
            </div>
            <img src="/logo.png" alt="Logo" style={{ width: 56, height: 56, borderRadius: '50%', border: '2px solid var(--gold-400)', background: '#fff', marginBottom: 8 }} />
            <h3 style={{ color: 'var(--gold-400)', fontSize: '1rem' }}>ChristKingdom Ministries</h3>
            <p style={{ color: 'var(--muted)', fontSize: '0.75rem', marginBottom: 12 }}>Throne of Grace &bull; Official Staff ID</p>
            <div style={{ background: '#fff', display: 'inline-block', padding: 10, borderRadius: 12, marginBottom: 12 }}>
              <img src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(idCardStaff.id)}`} alt="QR Code" style={{ display: 'block', width: 150, height: 150 }} />
            </div>
            <h2 style={{ color: '#fff', fontSize: '1.15rem' }}>{idCardStaff.name}</h2>
            <p style={{ color: 'var(--gold-400)', fontWeight: 700, fontSize: '0.9rem' }}>{idCardStaff.id}</p>
            <p style={{ color: 'var(--muted)', fontSize: '0.82rem', marginBottom: 14 }}>{idCardStaff.title} &bull; {idCardStaff.dept}</p>
            <button className="gold" style={{ width: '100%' }} onClick={() => window.print()}>🖨️ Print ID Card</button>
          </div>
        </div>
      )}
      {editStaff && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(16,20,51,0.88)', zIndex: 210, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: '100%', maxWidth: 380, border: '2px solid var(--gold-400)', background: '#101433' }}>
            <div className="section-title">
              <span>✏️ Edit Staff ({editStaff.id})</span>
              <button className="crimson" style={{ padding: '2px 8px' }} onClick={() => setEditStaff(null)}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input placeholder="Staff ID (e.g. CK-001)" value={editStaff.id} onChange={e => setEditStaff({ ...editStaff, id: e.target.value })} />
              <input placeholder="Full Name" value={editStaff.name} onChange={e => setEditStaff({ ...editStaff, name: e.target.value })} />
              <input placeholder="Department" value={editStaff.dept} onChange={e => setEditStaff({ ...editStaff, dept: e.target.value })} />
              <input placeholder="Job Title" value={editStaff.title} onChange={e => setEditStaff({ ...editStaff, title: e.target.value })} />
              <input placeholder="Phone" value={editStaff.phone || ''} onChange={e => setEditStaff({ ...editStaff, phone: e.target.value })} />
              <input type="email" placeholder="Email" value={editStaff.email || ''} onChange={e => setEditStaff({ ...editStaff, email: e.target.value })} />
              <input type="file" accept="image/*" title="Profile Photo" onChange={e => readPhotoFile(e.target.files[0], p => setEditStaff({ ...editStaff, photo: p }))} />
              <select value={editStaff.status} onChange={e => setEditStaff({ ...editStaff, status: e.target.value })}>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
              <button className="gold" onClick={saveEditStaff}>💾 Save Changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
