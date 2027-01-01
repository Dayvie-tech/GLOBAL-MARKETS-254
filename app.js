/* Global Marketing Agency frontend. Set the Supabase URL and anon key in config.js. */
(() => {
  const cfg = window.GMA_CONFIG || {};
  const configured = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const client = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  let currentUser = null, profile = null;
  // Portal tabs and workspace switching are delegated once, so handlers survive dashboard re-renders.
  document.addEventListener('click', event => {
    const workspaceToggle = event.target && typeof event.target.closest === 'function' ? event.target.closest('#toggleWorkspace') : null;
    if (workspaceToggle) {
      event.preventDefault();
      const switcher = $('#workspaceSwitcher');
      if (switcher && profile?.role === 'admin') setWorkspace(switcher.dataset.current === 'admin' ? 'member' : 'admin');
      return;
    }
    const el = event.target;
    const button = el && typeof el.closest === 'function' ? el.closest('[data-member-tab],[data-admin-tab]') : null;
    if (!button) return;
    const admin = button.hasAttribute('data-admin-tab');
    const target = admin ? button.dataset.adminTab : button.dataset.memberTab;
    const tabs = admin ? '[data-admin-tab]' : '[data-member-tab]';
    const modules = admin ? '[data-admin-module]' : '[data-member-module]';
    const attr = admin ? 'admin' : 'member';
    const panel = document.querySelector(modules+'[data-'+attr+'-module="'+target+'"]');
    if (!panel) return;
    document.querySelectorAll(tabs).forEach(tab => {
      const active = tab === button;
      tab.classList.toggle('active',active);
      tab.setAttribute('aria-selected',active?'true':'false');
    });
    document.querySelectorAll(modules).forEach(section => {
      const active = section === panel;
      section.classList.toggle('hidden',!active);
      section.setAttribute('aria-hidden',active?'false':'true');
    });
    if (button.scrollIntoView) button.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'});
  }, true);

  const toast = (msg) => { const el=$('#toast'); el.textContent=msg; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),3500); };
  const safe = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = v => `KSh ${Number(v||0).toLocaleString('en-KE',{maximumFractionDigits:2})}`;
  const status = v => `<span class="status ${safe(String(v||'pending').toLowerCase())}">${safe(v||'pending')}</span>`;
  const msg = (id, text, bad=false) => { const el=$('#'+id); if(el){el.textContent=text;el.style.color=bad?'var(--red)':'var(--gold2)';} };
  const needConfig = () => { if(!client){toast('Backend not configured yet. Follow README.md to connect Supabase.');return false;}return true; };
  const setAuthVisibility = (authenticated) => {
    document.body.classList.toggle('gma-authenticated', authenticated);
    if (typeof gmaSetInstallVisible === 'function' && typeof gmaIsStandalone === 'function') gmaSetInstallVisible(authenticated && !gmaIsStandalone() || !!gmaInstallPrompt);
    $('#auth').classList.toggle('hidden', authenticated);
    $('#navLogin').classList.toggle('hidden', authenticated);
    $('#navRegister').classList.toggle('hidden', authenticated);
    $('#heroRegister').classList.toggle('hidden', authenticated);
    $('#footerRegister').classList.toggle('hidden', authenticated);
  };
  const goAuth = (mode='register') => { $('#auth').scrollIntoView({behavior:'smooth'}); if(mode==='login') $('#loginForm input').focus(); else $('#registerForm input').focus(); };
  // Read referral links before registration so the code is ready when the form opens.
  const referralFromUrl = new URLSearchParams(window.location.search).get('ref');
  const referralInput = $('#registerForm [name="referral_code"]');
  if (referralInput && referralFromUrl) {
    referralInput.value = referralFromUrl.trim().slice(0,32);
    referralInput.setAttribute('readonly','readonly');
    const referralLabel = referralInput.closest('label');
    if (referralLabel) {
      const hint = document.createElement('small');
      hint.textContent = 'Referral code applied automatically from your invitation link.';
      referralLabel.appendChild(hint);
    }
  }
  document.addEventListener('click', async event => {
    const copyButton = event.target.closest('[data-copy-referral]');
    const shareButton = event.target.closest('[data-share-referral]');
    if (!copyButton && !shareButton) return;
    const link = $('#gmaReferralLink')?.value;
    if (!link) { toast('Your referral link is not ready yet.'); return; }
    if (shareButton && navigator.share) {
      try { await navigator.share({title:'Join Global Marketing Agency',text:'Sign up to Global Marketing Agency using my referral link:',url:link}); }
      catch (error) { if (error.name !== 'AbortError') toast('Could not open the share menu.'); }
      return;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(link);
      else { const field=$('#gmaReferralLink'); field.focus(); field.select(); document.execCommand('copy'); }
      toast('Referral link copied. Share it with your friends!');
    } catch (error) { toast('Copy failed. Select and copy the referral link manually.'); }
  });

  setAuthVisibility(false);
  $('#navRegister').onclick=()=>goAuth('register'); $('#heroRegister').onclick=()=>goAuth('register'); $('#navLogin').onclick=()=>goAuth('login');

  $('#registerForm').addEventListener('submit', async e => {
    e.preventDefault(); if(!needConfig()) return;
    const f=new FormData(e.currentTarget), full_name=String(f.get('full_name')).trim(), phone=String(f.get('phone')).trim(), email=String(f.get('email')).trim().toLowerCase(), password=String(f.get('password')), referralCode=String(f.get('referral_code')||'').trim();
    msg('registerMsg','Creating your account…');
    try {
      const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name,phone,referral_code:referralCode},emailRedirectTo:'https://dayvie-tech.github.io/GLOBAL-MARKETS-254/'}});
      if(error) throw error;
      if(data.user && data.session){ await ensureProfile(data.user,full_name,phone,referralCode); await refresh(); msg('registerMsg',''); }
      else {
        $('#authHeading').textContent='Check your email';
        $('#authSub').textContent='Your registration request was received. Confirm your email using the link we sent; then return to sign in and open your GMA workspace.';
        $('.auth-grid').classList.add('hidden');
      }
      document.querySelector('#registerForm').reset();
    } catch(err){msg('registerMsg',err.message||'Registration failed.',true);}
  });
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); if(!needConfig()) return;
    const f=new FormData(e.currentTarget); msg('loginMsg','Signing in…');
    try {const {error}=await client.auth.signInWithPassword({email:String(f.get('email')).trim().toLowerCase(),password:String(f.get('password'))});if(error)throw error;await refresh();$('#dashboard').scrollIntoView({behavior:'smooth'});msg('loginMsg','');}
    catch(err){msg('loginMsg',err.message||'Login failed.',true);}
  });
  $('#resetPassword').onclick=async()=>{if(!needConfig())return;const email=$('#loginForm [name=email]').value.trim();if(!email){msg('loginMsg','Enter your email address first.',true);return;}const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});msg('loginMsg',error?error.message:'If that email belongs to an account, a reset link will be sent.');};
  $('#logoutBtn').onclick=async()=>{if(client)await client.auth.signOut();currentUser=null;profile=null;$('#dashboard').classList.add('hidden');setAuthVisibility(false);$('.auth-grid').classList.remove('hidden');$('#authHeading').textContent='Welcome to Global Marketing Agency';$('#authSub').textContent='Create an account or sign in to continue to your workspace.';toast('You have been logged out.');};

  async function ensureProfile(user, fullName, phone, referralCode){
    // The trusted database trigger creates the profile and records valid referral codes.
    // Do not let browser code write privileged profile fields.
    return true;
  }
  async function getProfile(){const {data,error}=await client.from('profiles').select('*').eq('id',currentUser.id).maybeSingle();if(error)throw error;if(!data)throw new Error('Your profile is not ready yet. Confirm your email if required, then sign in again.');return data;}
  async function rows(table, query= q=>q){let q=client.from(table).select('*');q=query(q);const {data,error}=await q;if(error)throw error;return data||[];}
  async function refresh(){if(!client)return;const {data:{user}}=await client.auth.getUser();currentUser=user;setAuthVisibility(Boolean(user));if(!user){profile=null;$('#dashboard').classList.add('hidden');return;}try{profile=await getProfile();$('#dashboard').classList.remove('hidden');$('#welcomeText').textContent=`Signed in as ${profile.full_name} · Account ${profile.status}`;$('#dashTitle').textContent=profile.role==='admin'?'Admin dashboard':'Advertiser dashboard';const isAdmin=profile.role==='admin';$('#workspaceSwitcher').classList.toggle('hidden',!isAdmin);$('#userPanels').classList.toggle('hidden',isAdmin);$('#adminArea').classList.toggle('hidden',!isAdmin);$('#workspaceSwitcher').dataset.current=isAdmin?'admin':'member';const switchLabel=isAdmin?'Switch to Member Portal':'Switch to Admin Portal';$('#toggleWorkspace')?.setAttribute('aria-label',switchLabel);$('#toggleWorkspace span').textContent=switchLabel;await renderDashboard();}catch(err){toast(err.message);}}
  function card(title, body){return `<section class="dash-card"><h3>${title}</h3>${body}</section>`;}
  function list(items, render){return items.length?`<div class="data-list">${items.map(render).join('')}</div>`:'<p class="empty">Nothing to show yet.</p>';}
  function item(title, detail, st='', extra=''){return `<div class="data-item"><strong>${safe(title)}</strong><small>${safe(detail||'')}</small>${st?status(st):''}${extra}</div>`;}
  async function renderDashboard(){
    const [payments,campaigns,subs,withdrawals,refs,notifications]=await Promise.all([
      rows('payments',q=>q.eq('user_id',currentUser.id).order('created_at',{ascending:false})),
      rows('campaigns',q=>q.eq('active',true).lte('starts_at',new Date().toISOString()).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false})),
      rows('submissions',q=>q.eq('user_id',currentUser.id).order('created_at',{ascending:false})),
      rows('withdrawals',q=>q.eq('user_id',currentUser.id).order('created_at',{ascending:false})),
      rows('referrals',q=>q.eq('referrer_id',currentUser.id).order('created_at',{ascending:false})),
      rows('notifications',q=>q.eq('user_id',currentUser.id).order('created_at',{ascending:false}).limit(100))
    ]);
    const approvedViews=subs.filter(s=>s.status==='approved').reduce((n,s)=>n+Number(s.approved_views||0),0);
    const submissionEarnings=subs.filter(s=>s.status==='approved').reduce((n,s)=>n+Number(s.approved_views||0)*Number(s.rate_per_view||0),0);
    const eligibleReferralEarnings=refs.filter(r=>r.eligible).reduce((n,r)=>n+Number(r.bonus||0),0);
    const paidReferralBonuses=refs.filter(r=>r.eligible&&r.paid).reduce((n,r)=>n+Number(r.bonus||0),0);
    const totalApprovedEarnings=submissionEarnings+eligibleReferralEarnings;
    const reservedWithdrawals=withdrawals.filter(w=>['pending','approved'].includes(w.status)).reduce((n,w)=>n+Number(w.amount||0),0);
    const paidWithdrawals=withdrawals.filter(w=>w.status==='paid').reduce((n,w)=>n+Number(w.amount||0),0);
    const availableBalance=Math.max(0,submissionEarnings+(eligibleReferralEarnings-paidReferralBonuses)-reservedWithdrawals-paidWithdrawals);
    const pendingSubmissions=subs.filter(s=>s.status==='pending').length;
    const unreadCount=notifications.filter(n=>!n.read_at).length;
    $('#stats').innerHTML=[['Account status',profile.status],['Approved views',approvedViews],['Approved submissions',subs.filter(s=>s.status==='approved').length],['Referral records',refs.length]].map(([a,b])=>`<div class="stat"><span>${safe(a)}</span><strong>${safe(b)}</strong></div>`).join('');
    const notice=$('#pendingNotice');if(profile.status!=='active'){notice.classList.remove('hidden');notice.innerHTML='Your account is <strong>'+safe(profile.status)+'</strong>. Submit your KSh 200 registration payment reference and evidence. Campaign access opens after administrator review. <button class="btn small" type="button" data-go-payment>Submit payment evidence</button>';}else notice.classList.add('hidden');
    const canCampaign=profile.status==='active';
    const paymentForm=`<form id="paymentForm"><p>Pay the <b>KSh 200</b> registration fee using a secure M-Pesa STK Push. Enter your Safaricom number and approve the prompt on your phone. This is currently a sandbox test; no real money will be collected.</p><label>M-Pesa phone number<input name="mpesa_phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="16" value="${safe(profile.phone||'')}" placeholder="0712345678 or 254712345678"></label><button class="btn" type="submit">Send KSh 200 STK Push</button><small>After Safaricom confirms payment, GMA records the receipt. An administrator must still approve your account before campaign access.</small></form>`;
    const campaignBody=canCampaign?(campaigns.length?list(campaigns,c=>item(c.title,`${c.description||'Campaign'} · ${money(c.rate_per_view)} per approved view · Expires ${c.expires_at?new Date(c.expires_at).toLocaleString():'as stated by admin'}`,c.active?'active':'pending',`<div class="row-actions"><button class="btn small campaignDetails" data-id="${c.id}">View / download & accept</button></div>`)):(profile.role==='admin'?'<div class="campaign-empty"><strong>No active campaigns are available right now.</strong><p>Create a campaign in the Admin Portal. Once it is live, return here to accept the task, download its media and submit proof using this administrator account.</p><button class="btn small" type="button" data-open-admin-campaigns>Open Campaign Manager</button></div>':'<p class="empty">There are no active campaigns at the moment. Check again when a new campaign is published.</p>')):'<p class="empty">Campaigns unlock after your account is approved.</p>';
    const subForm=canCampaign?`<form id="submissionForm"><label>Campaign<select name="campaign_id" required>${campaigns.map(c=>`<option value="${c.id}">${safe(c.title)}</option>`).join('')}</select></label><label>Screenshot proof<input type="file" name="proof" accept="image/png,image/jpeg,image/webp" required></label><label>Claimed views<input type="number" name="claimed_views" min="0" max="10000000" required value="0"></label><button class="btn" type="submit">Upload proof</button><small>Submit only genuine, readable evidence within the campaign period. All views are subject to manual review.</small></form>`:'<p class="empty">Proof submission is available after account approval.</p>';
    const refCode=profile.referral_code||'being generated';
    const earningsRows=[
      ...subs.filter(x=>x.status==='approved').map(x=>({title:'Approved campaign earnings',amount:Number(x.approved_views||0)*Number(x.rate_per_view||0),detail:x.approved_views+' approved views · '+new Date(x.created_at).toLocaleString(),date:x.created_at})),
      ...refs.filter(x=>x.eligible).map(x=>({title:'Referral bonus',amount:Number(x.bonus||0),detail:x.paid?'Marked as paid':'Eligible referral bonus · '+new Date(x.created_at).toLocaleString(),date:x.created_at,paid:x.paid})),
      ...withdrawals.map(x=>({title:'Withdrawal · '+x.status,amount:-Number(x.amount||0),detail:x.method+' · '+new Date(x.created_at).toLocaleString(),date:x.created_at}))
    ].sort((a,b)=>new Date(b.date)-new Date(a.date));
    const earningsHistory=list(earningsRows,x=>item(x.title,(x.amount>=0?'+':'−')+money(Math.abs(x.amount))+' · '+x.detail,x.paid?'paid':''));
    const notificationList=notifications.length?'<div class="data-list">'+notifications.map(n=>'<div class="data-item '+(n.read_at?'':'notification-unread')+'"><strong>'+safe(n.title)+'</strong><small>'+safe(n.body)+' · '+new Date(n.created_at).toLocaleString()+'</small>'+(n.read_at?'':'<button class="btn small" type="button" data-notification-read="'+n.id+'">Mark as read</button>')+'</div>').join('')+'</div>':'<p class="empty">You have no notifications yet. Important account and campaign updates will appear here.</p>';
    const memberModules=[
      {id:'overview',label:'Overview',icon:'▦',html:card('Your GMA workspace','<p class="body-copy">Welcome to your advertiser workspace. Use the sections on the left to access each part of your account without scrolling through everything at once.</p><div class="member-quick-grid"><div><strong>'+safe(profile.status)+'</strong><span>Account status</span></div><div><strong>'+approvedViews+'</strong><span>Approved views</span></div><div><strong>'+money(availableBalance)+'</strong><span>Available balance</span></div><div><strong>'+unreadCount+'</strong><span>Unread notifications</span></div></div>'+(profile.status!=='active'?'<p class="muted">Complete your KSh 200 registration payment submission to unlock campaign access after review.</p><button class="btn" type="button" data-go-payment>Submit registration payment evidence</button>':'')+'<p class="muted">Only approved work and eligible referral bonuses count toward available funds. Campaign terms and manual review apply.</p>')},
      {id:'earnings',label:'Earnings & Balance',icon:'KSh',html:card('Your earnings at a glance','<div class="member-quick-grid"><div><strong>'+money(availableBalance)+'</strong><span>Available to withdraw</span></div><div><strong>'+money(totalApprovedEarnings)+'</strong><span>Total approved earnings</span></div><div><strong>'+money(reservedWithdrawals)+'</strong><span>Reserved withdrawals</span></div><div><strong>'+money(paidWithdrawals+paidReferralBonuses)+'</strong><span>Already paid</span></div></div><p class="muted">Pending proof reviews: '+pendingSubmissions+' submission(s). These are not included in your earnings or available balance. Minimum withdrawal is KSh 200.</p>'+card('Earnings activity',earningsHistory))},
      {id:'campaigns',label:'Campaigns',icon:'◈',html:card('Available campaigns',campaignBody)},
      {id:'proof',label:'Submit Proof',icon:'↑',html:card('Submit campaign proof',subForm)},
      {id:'submissions',label:'My Submissions',icon:'✓',html:card('My submissions',list(subs,x=>item('Claimed '+x.claimed_views+' views · approved '+x.approved_views,'Campaign '+x.campaign_id+' · submitted '+new Date(x.created_at).toLocaleString(),x.status,x.reviewer_note?'<small>Review note: '+safe(x.reviewer_note)+'</small>':'')))},
      {id:'referrals',label:'Referrals',icon:'↗',html:card('Your referral activity','<p>Your referral code: <b>'+safe(refCode)+'</b></p><p>Share your personal link. Anyone who registers through it will have your referral code filled in automatically.</p><label>Your personal referral link<input id="gmaReferralLink" type="text" readonly value="'+safe(location.origin+location.pathname+'?ref='+encodeURIComponent(refCode==='being generated'?'':refCode))+'" aria-label="Your personal referral link"></label><div class="row-actions"><button class="btn small" type="button" data-copy-referral>Copy referral link</button><button class="btn small" type="button" data-share-referral>Share link</button></div><p class="muted">A KSh 25 referral bonus is considered only when eligibility rules are satisfied and admin approves it.</p>'+list(refs,r=>item('Referral bonus '+money(r.bonus),'Referred user '+r.referred_user_id,r.paid?'paid':r.eligible?'approved':'pending')))},
      {id:'withdrawals',label:'Withdrawals',icon:'⇄',html:card('Withdrawal requests','<p class="muted">Minimum payout: <strong>KSh 200</strong>. Approved requests are reviewed by GMA admins before being sent through Safaricom B2C. Your payout status and M-Pesa reference will appear below.</p><form id="withdrawForm"><label>Amount (KSh)<input type="number" name="amount" min="200" step="1" max="'+Math.floor(availableBalance)+'" required placeholder="Minimum 200"></label><label>M-Pesa number<input name="destination" type="tel" inputmode="tel" autocomplete="tel" required maxlength="16" placeholder="0712345678 or 254712345678"></label><button class="btn" type="submit" '+(availableBalance<200?'disabled':'')+'>Request withdrawal</button></form>'+list(withdrawals,w=>item(money(w.amount),w.method+' · '+w.destination+' · '+new Date(w.created_at).toLocaleString()+(w.payout_reference?' · M-Pesa ref: '+w.payout_reference:'')+(w.payout_result?' · '+w.payout_result:''),w.status)))},
      {id:'notifications',label:'Notifications'+(unreadCount?' ('+unreadCount+')':''),icon:'●',html:card('Your notifications','<div class="row-actions"><button class="btn small" type="button" id="markAllNotifications" '+(unreadCount?'':'disabled')+'>Mark all as read</button></div>'+notificationList)},
      {id:'payment',label:'Registration Payment',icon:'₭',html:card('Registration payment',paymentForm+list(payments,p=>item(money(p.amount)+' · '+p.method,(p.mpesa_receipt_number?'M-Pesa receipt '+p.mpesa_receipt_number:p.checkout_request_id?'Checkout '+p.checkout_request_id:'Reference '+p.payment_reference)+' · '+(p.mpesa_status==='paid'?'Safaricom confirmed':p.mpesa_status==='failed'?'Payment failed':p.mpesa_status==='initiated'?'Awaiting M-Pesa confirmation':'Awaiting admin review')+' · '+new Date(p.created_at).toLocaleString(),p.status)))},
      {id:'account',label:'My Account',icon:'♙',html:card('Account details','<div class="data-list">'+item(profile.full_name,profile.email,profile.status)+item('Phone number',profile.phone)+item('Referral code',refCode)+'</div><p class="muted">Keep your email and phone details current. Never share your password or verification codes.</p>')},
      {id:'support',label:'Help & Support',icon:'?',html:card('Need help?','<p>For payment, campaign review or withdrawal questions, keep your transaction reference and relevant campaign details ready when contacting the agency through its published support channel.</p><p class="muted">Never send your password, one-time verification code or full payment PIN to anyone claiming to be support.</p>')}
    ];
    $('#userPanels').innerHTML='<div class="member-shell"><nav class="member-nav" aria-label="Member modules">'+memberModules.map((m,i)=>'<button type="button" class="member-nav-item '+(i===0?'active':'')+'" data-member-tab="'+m.id+'" aria-selected="'+(i===0?'true':'false')+'" aria-controls="member-panel-'+m.id+'"><span>'+m.icon+'</span>'+m.label+'</button>').join('')+'</nav><div class="member-workspace">'+memberModules.map((m,i)=>'<section id="member-panel-'+m.id+'" class="member-module '+(i===0?'':'hidden')+'" data-member-module="'+m.id+'" aria-hidden="'+(i===0?'false':'true')+'"><div class="member-module-heading"><p class="eyebrow">ADVERTISER WORKSPACE</p><h3>'+m.label+'</h3></div><div class="dashboard-grid">'+m.html+'</div></section>').join('')+'</div></div>';
    // Member navigation is handled by the document-level delegate.
    $$('[data-go-payment]').forEach(b=>b.addEventListener('click',()=>{
      const paymentTab=$('[data-member-tab="payment"]');
      if(paymentTab) paymentTab.click();
    }));
    $('#paymentForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,submit=form.querySelector('button[type="submit"]'),phone=String(new FormData(form).get('mpesa_phone')||'').trim();if(!phone){toast('Enter the M-Pesa phone number.');return;}submit.disabled=true;submit.textContent='Contacting Safaricom…';try{const {data:{session},error:sessionError}=await client.auth.getSession();if(sessionError)throw sessionError;if(!session?.access_token)throw new Error('Your session expired. Sign in again.');const response=await fetch(cfg.supabaseUrl+'/functions/v1/mpesa-stk-push',{method:'POST',headers:{'Content-Type':'application/json','apikey':cfg.supabaseAnonKey,'Authorization':'Bearer '+session.access_token},body:JSON.stringify({phone,amount:200})});const result=await response.json().catch(()=>({}));if(!response.ok||!result.success)throw new Error(result.error||'Safaricom could not start the payment.');toast('STK Push sent. Checkout ID: '+result.checkout_request_id+'. Complete the sandbox prompt.');await renderDashboard();}catch(err){toast('M-Pesa payment could not start: '+(err.message||'Please try again.'));}finally{submit.disabled=false;submit.textContent='Send KSh 200 STK Push';}});
    $('#submissionForm')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget),file=f.get('proof'),campaignId=f.get('campaign_id');if(!file||!file.size){toast('Choose a screenshot first.');return;}if(file.size>5*1024*1024){toast('Screenshot must be 5 MB or smaller.');return;}const ext=file.name.split('.').pop().toLowerCase();if(!['jpg','jpeg','png','webp'].includes(ext)){toast('Use JPG, PNG or WEBP.');return;}const path=`${currentUser.id}/${crypto.randomUUID()}.${ext}`;const {error:upErr}=await client.storage.from('proof-screenshots').upload(path,file,{contentType:file.type,upsert:false});if(upErr){toast(upErr.message);return;}const campaign=campaigns.find(c=>c.id===campaignId);const {error}=await client.from('submissions').insert({campaign_id:campaignId,user_id:currentUser.id,screenshot_path:path,claimed_views:Number(f.get('claimed_views')),rate_per_view:campaign?.rate_per_view||0});if(error){toast(error.message);return;}toast('Screenshot submitted for verification.');await renderDashboard();});
    $('#withdrawForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type="submit"]'),f=new FormData(form),amount=Number(f.get('amount')),phone=String(f.get('destination')||'').trim();if(!Number.isFinite(amount)||amount<200){toast('The minimum withdrawal request is KSh 200.');return;}if(amount>availableBalance){toast('Your request exceeds your available approved balance of '+money(availableBalance)+'.');return;}button.disabled=true;button.textContent='Submitting…';try{const {data,error}=await client.rpc('gma_request_wallet_withdrawal',{p_amount:amount,p_phone:phone});if(error)throw error;toast('Withdrawal request submitted. Your funds are reserved pending admin review.');await renderDashboard();}catch(err){toast(err.message||'Withdrawal request failed.');}finally{button.disabled=false;button.textContent='Request withdrawal';}});
    $$('[data-notification-read]').forEach(btn=>btn.addEventListener('click',async()=>{btn.disabled=true;const {error}=await client.from('notifications').update({read_at:new Date().toISOString()}).eq('id',btn.dataset.notificationRead).eq('user_id',currentUser.id);if(error){btn.disabled=false;toast('Could not update notification: '+error.message);return;}await renderDashboard();}));
    $('#markAllNotifications')?.addEventListener('click',async()=>{const button=$('#markAllNotifications');button.disabled=true;const {error}=await client.from('notifications').update({read_at:new Date().toISOString()}).eq('user_id',currentUser.id).is('read_at',null);if(error){button.disabled=false;toast('Could not update notifications: '+error.message);return;}toast('All notifications marked as read.');await renderDashboard();});
    $$('.campaignDetails').forEach(btn=>btn.addEventListener('click',async()=>{const c=campaigns.find(x=>x.id===btn.dataset.id);if(!c)return;btn.disabled=true;btn.textContent='Preparing download…';try{if(!c.media_path)throw new Error('This campaign has no download file yet. Contact the administrator.');const {data:file,error:downloadError}=await client.storage.from('campaign-media').download(c.media_path);if(downloadError)throw downloadError;if(!file)throw new Error('Supabase returned an empty campaign file.');const {data:existing,error:lookupError}=await client.from('campaign_assignments').select('id').eq('campaign_id',c.id).eq('user_id',currentUser.id).maybeSingle();if(lookupError)throw lookupError;const downloadedAt=new Date().toISOString();let assignmentError;if(existing){const result=await client.from('campaign_assignments').update({downloaded_at:downloadedAt}).eq('campaign_id',c.id).eq('user_id',currentUser.id);assignmentError=result.error;}else{const result=await client.from('campaign_assignments').insert({campaign_id:c.id,user_id:currentUser.id,downloaded_at:downloadedAt});assignmentError=result.error;}if(assignmentError)throw assignmentError;const objectUrl=URL.createObjectURL(file);const link=document.createElement('a');link.href=objectUrl;link.download=(c.media_path.split('/').pop()||'campaign-media').replace(/[^a-zA-Z0-9._-]/g,'_');link.style.display='none';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);btn.textContent='Download started';toast('Campaign download started. Check your Downloads folder.');}catch(err){toast('Campaign download failed: '+(err.message||'Please try again.'));btn.textContent='View / download & accept';}finally{btn.disabled=false;}}));
    if(profile.role==='admin'){await renderAdmin();$('[data-open-admin-campaigns]')?.addEventListener('click',()=>{setWorkspace('admin');$('#adminArea [data-admin-tab="campaigns"]')?.click();});}else $('#adminArea').classList.add('hidden');
  }
  function setWorkspace(which){
    const admin=which==='admin';
    $('#adminArea').classList.toggle('hidden',!admin);
    $('#userPanels').classList.toggle('hidden',admin);
    $('#workspaceSwitcher').dataset.current=admin?'admin':'member';
    const switchLabel=admin?'Switch to Member Portal':'Switch to Admin Portal';
    $('#toggleWorkspace')?.setAttribute('aria-label',switchLabel);
    $('#toggleWorkspace span').textContent=switchLabel;
    $('#dashTitle').textContent=admin?'Admin Portal':'Member Portal';
    $('#dashboard').scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function renderAdmin(){
    $('#adminArea').classList.remove('hidden');
    const [users,payments,campaigns,subs,withdrawals,refs,audit,walletAccounts]=await Promise.all([
      rows('profiles',q=>q.order('created_at',{ascending:false})),rows('payments',q=>q.order('created_at',{ascending:false})),rows('campaigns',q=>q.order('created_at',{ascending:false})),rows('submissions',q=>q.order('created_at',{ascending:false})),rows('withdrawals',q=>q.order('created_at',{ascending:false})),rows('referrals',q=>q.order('created_at',{ascending:false})),rows('admin_audit_log',q=>q.order('created_at',{ascending:false}).limit(100)),rows('wallet_accounts',q=>q.order('updated_at',{ascending:false}))
    ]);
    const walletByUser=new Map(walletAccounts.map(w=>[w.user_id,w]));
    const userCards=list(users,u=>{const wallet=walletByUser.get(u.id);const balanceLine=wallet?`Wallet · Available ${money(wallet.available_balance)} · Pending ${money(wallet.pending_balance)} · Reserved ${money(wallet.reserved_balance)}`:'Wallet · No wallet account yet';return item(u.full_name,`${u.email} · ${u.phone} · ${new Date(u.created_at).toLocaleDateString()} · ${balanceLine}`,u.status,`<div class="row-actions">${u.role!=='admin'&&u.status!=='active'?`<button class="btn small" data-user-action="active" data-id="${u.id}">Activate</button>`:''}${u.role!=='admin'&&u.status!=='suspended'?`<button class="btn small ghost" data-user-action="suspended" data-id="${u.id}">Suspend</button>`:''}</div>`)});
    const paymentCards=list(payments,p=>{const u=users.find(x=>x.id===p.user_id);const paymentDetail=p.mpesa_receipt_number?'M-Pesa receipt '+p.mpesa_receipt_number+' · Safaricom confirmed':p.mpesa_status==='failed'?'M-Pesa failed · '+(p.mpesa_result_desc||'No confirmation'):p.mpesa_status==='initiated'?'STK request '+(p.checkout_request_id||'being created')+' · awaiting customer confirmation':'Ref '+p.payment_reference;const actions=p.evidence_path?`<button class="btn small" data-payment-evidence="${safe(p.evidence_path)}">View payment evidence</button>`:p.method?.includes('M-Pesa')?'<span class="muted">Digital M-Pesa receipt</span>':'<span class="muted">No evidence attached</span>';const review=p.status==='pending'?(p.mpesa_status==='failed'?'<span class="muted">Failed · member must retry payment</span>':`<button class="btn small" data-payment-action="approved" data-id="${p.id}" data-user="${p.user_id}">Verify &amp; Approve</button><button class="btn small ghost" data-payment-action="rejected" data-id="${p.id}">Reject</button>`):'';return item(`${money(p.amount)} · ${u?.full_name||p.user_id}`,paymentDetail+' · '+new Date(p.created_at).toLocaleString(),p.status,`<div class="row-actions">${actions}${review}</div>`)});
    const subCards=list(subs,s=>{const u=users.find(x=>x.id===s.user_id);return item(`${u?.full_name||s.user_id} · claimed ${s.claimed_views}`,`Campaign ${s.campaign_id} · ${new Date(s.created_at).toLocaleString()}`,s.status,`<div class="row-actions"><button class="btn small" data-proof="${s.id}" data-path="${safe(s.screenshot_path)}">View proof</button>${s.status==='pending'?`<input class="approved-input" data-approved-for="${s.id}" type="number" min="0" max="10000000" value="${s.claimed_views}" aria-label="Approved views"><button class="btn small" data-sub-action="approved" data-id="${s.id}">Approve views</button><button class="btn small ghost" data-sub-action="rejected" data-id="${s.id}">Reject</button>`:''}</div>`)});
    const campaignCards=list(campaigns,c=>{const expired=new Date(c.expires_at).getTime()<=Date.now();const toggleLabel=expired?'Renew · 20 hours':c.active?'Pause campaign':'Resume campaign';return item(c.title,money(c.rate_per_view)+' per approved view · expires '+new Date(c.expires_at).toLocaleString(),c.active&&!expired?'active':'inactive','<div class="row-actions"><button class="btn small" type="button" data-campaign-edit="'+c.id+'">Edit details</button><button class="btn small ghost" type="button" data-campaign-toggle="'+c.id+'" data-active="'+c.active+'" data-expired="'+expired+'">'+toggleLabel+'</button><button class="btn small ghost" type="button" data-campaign-delete="'+c.id+'" data-media-path="'+safe(c.media_path||'')+'">Delete / archive</button></div>')});
    const withdrawalCards=list(withdrawals,w=>{const u=users.find(x=>x.id===w.user_id);const detail=`${w.method} · ${w.destination}${w.payout_reference?' · Ref: '+w.payout_reference:''}${w.payout_result?' · '+w.payout_result:''}`;const actions=w.status==='pending'?`<button class="btn small" data-withdraw-action="approved" data-id="${w.id}">Approve & send to Sandbox</button><button class="btn small ghost" data-withdraw-action="rejected" data-id="${w.id}">Reject</button>`:w.status==='approved'?`<button class="btn small" data-withdraw-action="send" data-id="${w.id}">Send / retry Sandbox B2C</button>`:'';return item(`${money(w.amount)} · ${u?.full_name||w.user_id}`,detail,w.status,`<div class="row-actions">${actions}</div>`)});
    const referralCards=list(refs,r=>item(`Bonus ${money(r.bonus)}`,`Referrer ${r.referrer_id} · referred ${r.referred_user_id}`,r.eligible?'approved':'pending',`<div class="row-actions">${!r.eligible?`<button class="btn small" data-ref-action="approve" data-id="${r.id}">Approve referral</button>`:''}</div>`));
    const campaignForm=`<form id="campaignForm"><label>Campaign title<input name="title" required maxlength="140" placeholder="e.g. Product awareness campaign"></label><label>Campaign instructions<textarea name="description" rows="4" required placeholder="Explain where to post, what to say, restrictions and what evidence members must submit."></textarea></label><label>Rate per approved view (KSh)<input name="rate_per_view" type="number" min="0" step="0.01" value="50" required></label><label>Campaign media (JPG, PNG, WEBP or MP4 · max 10 MB)<input name="media" type="file" accept="image/png,image/jpeg,image/webp,video/mp4" required></label><button class="btn" type="submit">Create and publish 20-hour campaign</button><small>The campaign starts immediately and expires after 20 hours. Members see it only while it is live.</small></form>`;

    const adminStats='<div class="admin-overview-grid">'+[
      ['Total members',users.length],
      ['Pending payments',payments.filter(x=>x.status==='pending').length],
      ['Active campaigns',campaigns.filter(x=>x.active).length],
      ['Pending proofs',subs.filter(x=>x.status==='pending').length],
      ['Pending withdrawals',withdrawals.filter(x=>x.status==='pending').length],
      ['Referral reviews',refs.filter(x=>!x.eligible).length]
    ].map(x=>'<div class="admin-metric"><span>'+safe(x[0])+'</span><strong>'+safe(x[1])+'</strong></div>').join('')+'</div>';
    const analyticsRangeDays=days=>days==='all'?null:Number(days||30);
    const analyticsPanel=(range='30')=>{
      const days=analyticsRangeDays(range),now=Date.now(),cutoff=days?now-days*86400000:0,previousCutoff=days?cutoff-days*86400000:0;
      const inRange=x=>new Date(x.created_at).getTime()>=cutoff;
      const inPrevious=x=>days&&new Date(x.created_at).getTime()>=previousCutoff&&new Date(x.created_at).getTime()<cutoff;
      const recentUsers=users.filter(inRange),recentSubs=subs.filter(inRange),recentPayments=payments.filter(inRange),recentWithdrawals=withdrawals.filter(inRange),recentRefs=refs.filter(inRange),recentCampaigns=campaigns.filter(inRange);
      const approvedPayments=recentPayments.filter(x=>x.status==='approved');
      const paidOut=recentWithdrawals.filter(x=>x.status==='paid').reduce((n,x)=>n+Number(x.amount||0),0);
      const revenue=approvedPayments.reduce((n,x)=>n+Number(x.amount||0),0);
      const approved=recentSubs.filter(x=>x.status==='approved').length;
      const previousSubs=subs.filter(inPrevious).length,previousUsers=users.filter(inPrevious).length;
      const comparison=(current,previous)=>!days?'All-time':previous?((current-previous)>0?'+':'')+Math.round((current-previous)/previous*100)+'% vs previous period':current?'New activity':'No activity';
      const campaignRows=campaigns.map(c=>{const cs=recentSubs.filter(s=>s.campaign_id===c.id);return {title:c.title,total:cs.length,approved:cs.filter(s=>s.status==='approved').length,pending:cs.filter(s=>s.status==='pending').length};}).filter(x=>x.total).sort((a,b)=>b.total-a.total).slice(0,6);
      const trendDays=7,trend=Array.from({length:trendDays},(_,i)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-(trendDays-1-i));const next=new Date(d);next.setDate(next.getDate()+1);return {label:d.toLocaleDateString('en-KE',{weekday:'short'}),members:users.filter(x=>new Date(x.created_at)>=d&&new Date(x.created_at)<next).length,proofs:subs.filter(x=>new Date(x.created_at)>=d&&new Date(x.created_at)<next).length};});
      const maxTrend=Math.max(1,...trend.flatMap(x=>[x.members,x.proofs]));
      return '<div class="analytics-toolbar"><label>Reporting period <select id="analyticsRange"><option value="7" '+(range==='7'?'selected':'')+'>Last 7 days</option><option value="30" '+(range==='30'?'selected':'')+'>Last 30 days</option><option value="90" '+(range==='90'?'selected':'')+'>Last 90 days</option><option value="all" '+(range==='all'?'selected':'')+'>All time</option></select></label><button class="btn small" type="button" id="analyticsExport">Export report CSV</button></div>'+
      '<div class="admin-overview-grid analytics-kpis">'+[['New members',recentUsers.length,comparison(recentUsers.length,previousUsers)],['Active advertisers',users.filter(x=>x.role!=='admin'&&x.status==='active').length,'Private admin metric · current total'],['Campaigns created',recentCampaigns.length,'Selected period'],['Proof submissions',recentSubs.length,comparison(recentSubs.length,previousSubs)],['Approved proofs',approved,'Selected period'],['Confirmed revenue',money(revenue),'Approved payments'],['Paid withdrawals',money(paidOut),'Marked paid'],['Eligible referral bonuses',money(recentRefs.filter(x=>x.eligible).reduce((n,x)=>n+Number(x.bonus||0),0)),'Selected period']].map(x=>'<div class="admin-metric"><span>'+safe(x[0])+'</span><strong>'+safe(x[1])+'</strong><small>'+safe(x[2])+'</small></div>').join('')+'</div>'+
      '<div class="analytics-grid"><div class="analytics-card"><h4>Activity trend · last 7 days</h4><div class="analytics-bars">'+trend.map(x=>'<div class="analytics-bar-group"><div class="analytics-bar-pair"><i title="'+x.members+' new members" style="height:'+Math.max(3,x.members/maxTrend*100)+'%"></i><i class="proof-bar" title="'+x.proofs+' proof submissions" style="height:'+Math.max(3,x.proofs/maxTrend*100)+'%"></i></div><small>'+safe(x.label)+'</small></div>').join('')+'</div><p class="analytics-legend"><span>Members</span><span>Proof submissions</span></p></div><div class="analytics-card"><h4>Campaign performance</h4>'+(campaignRows.length?'<div class="data-list">'+campaignRows.map(x=>'<div class="data-item"><strong>'+safe(x.title)+'</strong><small>'+x.total+' submissions · '+x.approved+' approved · '+x.pending+' pending</small></div>').join('')+'</div>':'<p class="empty">No campaign submissions in this period.</p>')+'</div></div>'+
      '<p class="muted analytics-note">Figures are calculated from current Supabase records. Revenue counts approved registration payments only; payout totals count withdrawals marked paid. Screenshot submissions are not treated as verified view counts.</p>';
    };
    const adminModules=[
      {id:'overview',label:'Overview',icon:'▦',html:card('Operations snapshot',adminStats+'<p class="muted">Use the sections on the left to manage the GMA platform. All approvals and account changes remain subject to database permissions.</p>')},
      {id:'members',label:'Member Management',icon:'♙',html:card('Advertisers ('+users.length+')',userCards)},
      {id:'payments',label:'Payment Verification',icon:'₭',html:card('Payment verification ('+payments.length+')',paymentCards)},
      {id:'analytics',label:'Analytics',icon:'▤',html:card('Platform performance',analyticsPanel())},
      {id:'campaigns',label:'Campaign Manager',icon:'◈',html:card('Create and manage campaigns',campaignForm+campaignCards+"<dialog id=\"campaignEditDialog\" class=\"campaign-edit-dialog\"><form id=\"campaignEditForm\"><div class=\"dialog-heading\"><p class=\"eyebrow\">CAMPAIGN SETTINGS</p><h3>Edit campaign</h3><p class=\"muted\">Update the campaign brief, rate or schedule. Existing assignments and submitted proofs remain linked.</p></div><input type=\"hidden\" name=\"id\"><label>Campaign title<input name=\"title\" required maxlength=\"140\"></label><label>Campaign instructions<textarea name=\"description\" rows=\"5\" required></textarea></label><label>Rate per approved view (KSh)<input name=\"rate_per_view\" type=\"number\" min=\"0\" step=\"0.01\" required></label><label>Starts at<input name=\"starts_at\" type=\"datetime-local\" required></label><label>Expires at<input name=\"expires_at\" type=\"datetime-local\" required></label><div class=\"row-actions\"><button class=\"btn\" type=\"submit\">Save changes</button><button class=\"btn ghost\" type=\"button\" id=\"cancelCampaignEdit\">Cancel</button></div></form></dialog>")},
      {id:'proofs',label:'Submission & Proof Review',icon:'✓',html:card('Proof review ('+subs.length+')',subCards)},
      {id:'referrals',label:'Referral Management',icon:'↗',html:card('Referral reviews ('+refs.length+')',referralCards)},
      {id:'payouts',label:'Withdrawals & Payouts',icon:'₦',html:card('Withdrawal requests ('+withdrawals.length+')',withdrawalCards)},
      {id:'activity',label:'Activity & Audit History',icon:'◷',html:card('Latest administrative and platform events',list(audit,a=>item(a.action+' · '+a.entity_table,'Record '+(a.entity_id||'—')+' · '+(a.changed_fields||[]).join(', ')+' · '+new Date(a.created_at).toLocaleString(),a.action.toLowerCase()))+'<p class="muted">Showing the latest 100 recorded changes. Sensitive row contents are not stored in this audit view.</p>')},
      {id:'daraja',label:'Daraja B2C',icon:'₭',html:card('Safaricom B2C Sandbox connection','<p class="muted">Check whether GMA can authenticate with Safaricom Daraja Sandbox using the credentials stored securely in Supabase Edge Function secrets.</p><div class="data-list"><div class="data-item"><strong>Function</strong><small>daraja-b2c-credential-test</small><span class="status active">Deployed · Active</span></div><div class="data-item"><strong>Environment</strong><small>Safaricom Sandbox OAuth</small></div><div class="data-item"><strong>Payment safety</strong><small>This check only requests an OAuth token. It does not send money or initiate a B2C payment.</small></div></div><div class="row-actions"><button class="btn" type="button" id="darajaCredentialTest">Check Sandbox connection</button></div><p class="form-msg" id="darajaCredentialResult" role="status" aria-live="polite">Not tested from this dashboard yet.</p><p class="muted">Only authorised GMA administrators can run this check. Consumer keys, secrets and access tokens are never displayed here.</p>')},
      {id:'settings',label:'Admin Settings',icon:'⚙',html:card('Administrator account','<div class="data-list">'+item(profile.full_name,profile.email,'admin')+item('Access level','Authorised GMA administrator')+item('Security','Administrative actions are restricted by Supabase row-level security')+'</div><p class="muted">Role changes and security-sensitive settings are not editable from this public browser interface.</p>')}
    ];
    const pendingPaymentCount=payments.filter(p=>p.status==='pending').length;
     $('#adminPanels').innerHTML='<div class="admin-payment-shortcut"><div><span class="eyebrow">ACTION REQUIRED</span><strong>Payment verification</strong><small>'+pendingPaymentCount+' payment(s) awaiting review</small></div><button type="button" class="btn" data-admin-tab="payments">Open payment verification <span aria-hidden="true">↗</span></button></div><div class="admin-shell"><nav class="admin-nav" aria-label="Admin modules">'+adminModules.map((m,i)=>'<button type="button" class="admin-nav-item '+(i===0?'active':'')+'" data-admin-tab="'+m.id+'"><span>'+m.icon+'</span>'+m.label+(m.id==='payments'&&pendingPaymentCount?' <b class="nav-count">'+pendingPaymentCount+'</b>':'')+'</button>').join('')+'</nav><div class="admin-workspace">'+adminModules.map((m,i)=>'<section class="admin-module '+(i===0?'':'hidden')+'" data-admin-module="'+m.id+'"><div class="admin-module-heading"><p class="eyebrow">GMA ADMINISTRATION</p><h3>'+m.label+'</h3></div><div class="dashboard-grid">'+m.html+'</div></section>').join('')+'</div></div>';
    // Admin navigation is handled by the document-level delegate.
    const bindAnalytics=()=>{$('#analyticsRange')?.addEventListener('change',e=>{const section=$('[data-admin-module="analytics"]');const target=section?.querySelector('.dashboard-grid');if(target)target.innerHTML=card('Platform performance',analyticsPanel(e.target.value));bindAnalytics();});$('#analyticsExport')?.addEventListener('click',()=>{const days=analyticsRangeDays($('#analyticsRange')?.value||'30'),cutoff=days?Date.now()-days*86400000:0,records=[['Category','Date','Record','Status','Amount KSh']];const add=(kind,items,label,statusField,amountField)=>items.filter(x=>new Date(x.created_at).getTime()>=cutoff).forEach(x=>records.push([kind,new Date(x.created_at).toISOString(),label(x),statusField?x[statusField]:'',amountField?Number(x[amountField]||0):'']));add('Member',users,x=>x.full_name,'status');add('Campaign',campaigns,x=>x.title,'active');add('Payment',payments,x=>x.payment_reference,'status','amount');add('Submission',subs,x=>x.campaign_id,'status','approved_views');add('Withdrawal',withdrawals,x=>x.method+' · '+x.destination,'status','amount');add('Referral',refs,x=>x.referred_user_id,'eligible','bonus');const csv=records.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='gma-analytics-report.csv';a.click();URL.revokeObjectURL(url);});};
    bindAnalytics();
    $('#darajaCredentialTest')?.addEventListener('click',async()=>{
      const button=$('#darajaCredentialTest'),result=$('#darajaCredentialResult');
      if(!client){result.textContent='GMA Supabase connection is not configured.';return;}
      button.disabled=true;button.textContent='Checking Safaricom…';result.textContent='Contacting the Safaricom Sandbox OAuth endpoint securely…';result.style.color='';
      try{
        const {data,error}=await client.functions.invoke('daraja-b2c-credential-test',{body:{}});
        if(error)throw new Error(data?.message||error.message||'The function request failed.');
        if(data?.authenticated===true){
          result.textContent='Connected: Safaricom accepted the Sandbox credentials. No payment was initiated.';
          result.style.color='var(--gold2)';
        }else{
          result.textContent=data?.message||'The function responded, but authentication was not confirmed.';
          result.style.color='var(--red)';
        }
      }catch(err){
        result.textContent='Connection check failed: '+(err.message||'Please try again.');
        result.style.color='var(--red)';
      }finally{button.disabled=false;button.textContent='Check Sandbox connection';}
    });
    const campaignDialog=$('#campaignEditDialog');
    const toLocalDateTime=value=>{const d=new Date(value);if(Number.isNaN(d.getTime()))return '';d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16);};
    $$('[data-campaign-edit]').forEach(b=>b.onclick=()=>{const c=campaigns.find(x=>x.id===b.dataset.campaignEdit);if(!c)return;const form=$('#campaignEditForm');form.elements.id.value=c.id;form.elements.title.value=c.title||'';form.elements.description.value=c.description||'';form.elements.rate_per_view.value=c.rate_per_view;form.elements.starts_at.value=toLocalDateTime(c.starts_at);form.elements.expires_at.value=toLocalDateTime(c.expires_at);campaignDialog?.showModal();});
    $('#cancelCampaignEdit')?.addEventListener('click',()=>campaignDialog?.close());
    $('#campaignEditForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,submit=form.querySelector('button[type="submit"]'),f=new FormData(form),id=String(f.get('id')),title=String(f.get('title')||'').trim(),description=String(f.get('description')||'').trim(),rate=Number(f.get('rate_per_view')),starts=new Date(String(f.get('starts_at'))),expires=new Date(String(f.get('expires_at')));if(!title||!description||!Number.isFinite(rate)||rate<0||Number.isNaN(starts.getTime())||Number.isNaN(expires.getTime())||expires<=starts){toast('Check the campaign details and ensure the expiry is later than the start.');return;}submit.disabled=true;submit.textContent='Saving…';try{const {error}=await client.from('campaigns').update({title,description,rate_per_view:rate,starts_at:starts.toISOString(),expires_at:expires.toISOString()}).eq('id',id);if(error)throw error;campaignDialog?.close();toast('Campaign details updated.');await renderDashboard();$('#adminArea [data-admin-tab="campaigns"]')?.click();}catch(err){toast('Campaign update failed: '+(err.message||'Please try again.'));}finally{submit.disabled=false;submit.textContent='Save changes';}});
    $$('[data-campaign-toggle]').forEach(b=>b.onclick=async()=>{const id=b.dataset.campaignToggle,expired=b.dataset.expired==='true',currentlyActive=b.dataset.active==='true';let changes;if(expired){if(!confirm('This campaign has expired. Renew it for a fresh 20-hour period?'))return;const starts=new Date(),ends=new Date(starts.getTime()+20*60*60*1000);changes={active:true,starts_at:starts.toISOString(),expires_at:ends.toISOString()};}else changes={active:!currentlyActive};b.disabled=true;b.textContent='Updating…';try{const {error}=await client.from('campaigns').update(changes).eq('id',id);if(error)throw error;toast(expired?'Campaign renewed and published for 20 hours.':currentlyActive?'Campaign paused.':'Campaign resumed.');await renderDashboard();$('#adminArea [data-admin-tab="campaigns"]')?.click();}catch(err){toast('Campaign status could not be changed: '+(err.message||'Please try again.'));b.disabled=false;b.textContent=currentlyActive?'Pause campaign':'Resume campaign';}});
    $$('[data-campaign-delete]').forEach(b=>b.onclick=async()=>{
      const id=b.dataset.campaignDelete,mediaPath=b.dataset.mediaPath;
      if(!confirm('Delete this campaign? If members have assignments or submissions, it will be archived instead so review and payment history are preserved.'))return;
      b.disabled=true;b.textContent='Processing…';
      try{
        const [assignments,submissions]=await Promise.all([
          client.from('campaign_assignments').select('id',{count:'exact',head:true}).eq('campaign_id',id),
          client.from('submissions').select('id',{count:'exact',head:true}).eq('campaign_id',id)
        ]);
        if(assignments.error)throw assignments.error;
        if(submissions.error)throw submissions.error;
        if((assignments.count||0)>0||(submissions.count||0)>0){
          const {error}=await client.from('campaigns').update({active:false}).eq('id',id);
          if(error)throw error;
          toast('Campaign archived. Existing member assignments and proof history were preserved.');
        }else{
          const {error}=await client.from('campaigns').delete().eq('id',id);
          if(error)throw error;
          if(mediaPath){const {error:storageError}=await client.storage.from('campaign-media').remove([mediaPath]);if(storageError)toast('Campaign deleted, but its media file could not be removed: '+storageError.message);}
          toast('Campaign deleted successfully.');
        }
        await renderDashboard();
        $('#adminArea [data-admin-tab="campaigns"]')?.click();
      }catch(err){toast('Campaign could not be deleted: '+(err.message||'Please try again.'));b.disabled=false;b.textContent='Delete campaign';}
    });
    $$('[data-user-action]').forEach(b=>b.onclick=async()=>{const {error}=await client.from('profiles').update({status:b.dataset.userAction}).eq('id',b.dataset.id);if(error)toast(error.message);else{toast('Account status updated.');await renderDashboard();}});
    $$('[data-payment-evidence]').forEach(b=>b.onclick=async()=>{const {data,error}=await client.storage.from('payment-evidence').createSignedUrl(b.dataset.paymentEvidence,300);if(error){toast(error.message);return;}window.open(data.signedUrl,'_blank','noopener');});
    $$('[data-payment-action]').forEach(b=>b.onclick=async()=>{const {error}=await client.from('payments').update({status:b.dataset.paymentAction,verified_by:currentUser.id,verified_at:new Date().toISOString()}).eq('id',b.dataset.id);if(error){toast(error.message);return;}if(b.dataset.paymentAction==='approved'){const {error:e2}=await client.from('profiles').update({status:'active'}).eq('id',b.dataset.user);if(e2)toast('Payment approved but account status update failed: '+e2.message);}toast('Payment review saved.');await renderDashboard();});
    $$('[data-sub-action]').forEach(b=>b.onclick=async()=>{const id=b.dataset.id;const approved=Number($(`[data-approved-for="${id}"]`)?.value||0);const {error}=await client.from('submissions').update({status:b.dataset.subAction,approved_views:b.dataset.subAction==='approved'?approved:0,reviewed_by:currentUser.id,reviewed_at:new Date().toISOString()}).eq('id',id);if(error)toast(error.message);else{toast('Submission review saved.');await renderDashboard();}});
    $('[data-withdraw-action]').forEach(b=>b.onclick=async()=>{const action=b.dataset.withdrawAction,id=b.dataset.id;b.disabled=true;const original=b.textContent;b.textContent=action==='send'?'Sending…':'Saving…';try{if(action==='approved'||action==='rejected'){const {error}=await client.rpc('gma_admin_review_wallet_withdrawal',{p_withdrawal_id:id,p_decision:action,p_payout_reference:null,p_payout_result:null});if(error)throw error;if(action==='approved'){const {data,error:sendError}=await client.functions.invoke('daraja-b2c-payout',{body:{withdrawal_id:id}});if(sendError)throw new Error(data?.error||sendError.message);if(!data?.ok)throw new Error(data?.error||data?.provider_message||'Sandbox payout request failed.');toast('Approved and submitted to Safaricom Sandbox. Awaiting callback.');}else toast('Withdrawal rejected and reserved funds released.');}else if(action==='send'){const {data,error}=await client.functions.invoke('daraja-b2c-payout',{body:{withdrawal_id:id}});if(error)throw new Error(data?.error||error.message);if(!data?.ok)throw new Error(data?.error||data?.provider_message||'Sandbox payout request failed.');toast('Sandbox payout submitted. Awaiting Safaricom callback.');}await renderDashboard();}catch(err){toast('Payout action: '+(err.message||'Please try again.'));await renderDashboard();}finally{b.disabled=false;b.textContent=original;}});
    $$('[data-ref-action]').forEach(b=>b.onclick=async()=>{const {error}=await client.from('referrals').update({eligible:true}).eq('id',b.dataset.id);if(error)toast(error.message);else{toast('Referral marked eligible.');await renderDashboard();}});
    $$('[data-proof]').forEach(b=>b.onclick=async()=>{const {data,error}=await client.storage.from('proof-screenshots').createSignedUrl(b.dataset.path,300);if(error)toast(error.message);else window.open(data.signedUrl,'_blank','noopener');});
    $('#campaignForm')?.addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,submit=form.querySelector('button[type="submit"]'),f=new FormData(form),file=f.get('media'),title=String(f.get('title')||'').trim(),description=String(f.get('description')||'').trim(),rate=Number(f.get('rate_per_view'));if(!title||!description){toast('Enter a campaign title and full instructions.');return;}if(!file||!file.size){toast('Choose the campaign media file before publishing.');return;}if(file.size>10*1024*1024){toast('Campaign media must be 10 MB or smaller.');return;}if(!['image/jpeg','image/png','image/webp','video/mp4'].includes(file.type)){toast('Use JPG, PNG, WEBP or MP4 campaign media.');return;}if(!Number.isFinite(rate)||rate<0){toast('Enter a valid rate per approved view.');return;}submit.disabled=true;submit.textContent='Publishing campaign…';let uploadedPath='';try{const ext=file.name.split('.').pop().toLowerCase();uploadedPath=currentUser.id+'/'+crypto.randomUUID()+'.'+ext;const {error:uploadError}=await client.storage.from('campaign-media').upload(uploadedPath,file,{contentType:file.type,upsert:false});if(uploadError)throw uploadError;const starts=new Date(),expires=new Date(starts.getTime()+20*60*60*1000);const {error}=await client.from('campaigns').insert({title,description,rate_per_view:rate,starts_at:starts.toISOString(),expires_at:expires.toISOString(),media_path:uploadedPath,active:true,created_by:currentUser.id});if(error)throw error;toast('Campaign published successfully. It is live for 20 hours.');await renderDashboard();$('#adminArea [data-admin-tab="campaigns"]')?.click();}catch(err){if(uploadedPath)await client.storage.from('campaign-media').remove([uploadedPath]);toast('Campaign could not be published: '+(err.message||'Please try again.'));submit.disabled=false;submit.textContent='Create and publish 20-hour campaign';}});
  }
  $('#feeStkPrompt')?.addEventListener('click',async()=>{
    if(!client){toast('Payment is unavailable because the GMA backend is not configured.');$('#auth')?.scrollIntoView({behavior:'smooth'});return;}
    if(!currentUser){$('#auth')?.scrollIntoView({behavior:'smooth'});toast('Please register or sign in first. Then tap Pay KSh 200 now to send your M-Pesa prompt.');return;}
    try{
      if(!profile) await refresh();
      if(profile?.status==='active'){toast('Your GMA account is already active. No registration payment is needed.');return;}
      await renderDashboard();
      const paymentTab=$('[data-member-tab="payment"]');
      if(paymentTab) paymentTab.click();
      $('#dashboard')?.scrollIntoView({behavior:'smooth'});
    }catch(err){toast('Could not open payment: '+(err.message||'Please try again.'));}
  });
  if(client){client.auth.onAuthStateChange(()=>setTimeout(refresh,0));refresh().catch(console.error);} else {console.info('Supabase is not configured. Add config.js to enable authentication and dashboards.');}
})();
