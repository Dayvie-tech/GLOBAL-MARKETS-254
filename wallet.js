/* GMA Wallet UI — balances are read from the protected Supabase ledger. */
(() => {
  const cfg=window.GMA_CONFIG||{};
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient)return;
  const db=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
  const $=(s,r=document)=>r.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>'KSh '+Number(v||0).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2});
  let busy=false;
  async function user(){const {data,error}=await db.auth.getUser();if(error)throw error;return data.user;}
  async function memberWallet(){
    const u=await user();if(!u)return;
    const [{data:w,error:we},{data:tx,error:te},{data:ws,error:xe}]=await Promise.all([
      db.from('wallet_accounts').select('*').eq('user_id',u.id).maybeSingle(),
      db.from('wallet_transactions').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(100),
      db.from('withdrawals').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(50)
    ]);
    if(we)throw we;if(te)throw te;if(xe)throw xe;
    const wallet=w||{available_balance:0,pending_balance:0,reserved_balance:0};
    const earnings=$('[data-member-module="earnings"]');
    const memberSig=JSON.stringify({wallet,tx:(tx||[]).map(x=>x.id+':'+x.created_at),ws:(ws||[]).map(x=>x.id+':'+x.status+':'+x.payout_reference)});
    if(earnings&&earnings.dataset.gmaWalletSig!==memberSig){earnings.dataset.gmaWalletSig=memberSig;
      const nav=$('[data-member-tab="earnings"]');if(nav)nav.innerHTML='<span>KSh</span>GMA Wallet';
      earnings.dataset.gmaWalletReady='1';
      earnings.innerHTML='<div class="member-module-heading"><p class="eyebrow">YOUR MONEY · GMA WALLET</p><h3>Wallet overview</h3><p class="muted">Your balances update from verified campaign and wallet transactions.</p></div>'+
        '<div class="member-quick-grid"><div><strong>'+money(wallet.available_balance)+'</strong><span>Available balance</span></div><div><strong>'+money(wallet.pending_balance)+'</strong><span>Pending balance</span></div><div><strong>'+money(wallet.reserved_balance)+'</strong><span>Reserved for withdrawals</span></div><div><strong>'+money((tx||[]).filter(x=>['campaign_earning','referral_bonus','admin_credit'].includes(x.entry_type)).reduce((n,x)=>n+Number(x.amount||0),0))+'</strong><span>Total wallet credits</span></div></div>'+
        '<h4>Transaction history</h4><div class="data-list">'+((tx||[]).length?(tx||[]).map(t=>'<div class="data-item"><strong>'+esc(t.entry_type.replaceAll('_',' '))+' · '+money(t.amount)+'</strong><small>'+esc(t.description||'Wallet transaction')+' · '+new Date(t.created_at).toLocaleString('en-KE')+'</small></div>').join(''):'<p class="empty">No wallet transactions yet. Approved campaign earnings will appear here.</p>')+'</div>';
    }
    const withdrawals=$('[data-member-module="withdrawals"]');
    if(withdrawals&&withdrawals.dataset.gmaWalletSig!==memberSig){withdrawals.dataset.gmaWalletSig=memberSig;
      withdrawals.dataset.gmaWalletReady='1';
      withdrawals.innerHTML='<div class="member-module-heading"><p class="eyebrow">PAYOUTS · M-PESA</p><h3>Request a withdrawal</h3><p class="muted">Minimum withdrawal KSh 2,000. Funds are reserved immediately and released if an administrator rejects the request.</p></div>'+
        '<div class="member-quick-grid"><div><strong>'+money(wallet.available_balance)+'</strong><span>Available to withdraw</span></div><div><strong>'+money(wallet.reserved_balance)+'</strong><span>Currently reserved</span></div></div>'+
        '<form id="gmaWalletWithdrawForm"><label>Amount (KSh)<input name="amount" type="number" min="2000" step="1" max="'+Math.floor(Number(wallet.available_balance||0))+'" required placeholder="Minimum 2000"></label><label>M-Pesa phone number<input name="phone" type="tel" inputmode="tel" maxlength="16" required placeholder="0712345678 or 254712345678"></label><button class="btn" type="submit" '+(Number(wallet.available_balance||0)<2000?'disabled':'')+'>Request M-Pesa withdrawal</button><p class="form-msg" id="gmaWalletWithdrawMsg" role="status"></p></form>'+
        '<h4>Withdrawal history</h4><div class="data-list">'+((ws||[]).length?(ws||[]).map(x=>'<div class="data-item"><strong>'+money(x.amount)+' · '+esc(x.status)+'</strong><small>M-Pesa · '+esc(x.destination)+' · '+new Date(x.created_at).toLocaleString('en-KE')+(x.payout_reference?' · Receipt '+esc(x.payout_reference):'')+'</small></div>').join(''):'<p class="empty">No withdrawal requests yet.</p>')+'</div>';
    }
  }
  async function adminWallet(){
    const u=await user();if(!u)return;
    const {data:profile,error:pe}=await db.from('profiles').select('role').eq('id',u.id).maybeSingle();
    if(pe||profile?.role!=='admin')return;
    const [{data:wallets,error:we},{data:tx,error:te},{data:users,error:ue},{data:withdrawals,error:xe}]=await Promise.all([
      db.from('wallet_accounts').select('*').order('updated_at',{ascending:false}),
      db.from('wallet_transactions').select('*').order('created_at',{ascending:false}).limit(200),
      db.from('profiles').select('id,full_name,role'),
      db.from('withdrawals').select('*').in('status',['pending','approved']).order('created_at',{ascending:false})
    ]);
    if(we)throw we;if(te)throw te;if(ue)throw ue;if(xe)throw xe;
    const panel=$('[data-admin-module="payouts"]');if(!panel)return;
    const adminSig=JSON.stringify({wallets:(wallets||[]).map(x=>x.user_id+':'+x.available_balance+':'+x.pending_balance+':'+x.reserved_balance),tx:(tx||[]).map(x=>x.id),withdrawals:(withdrawals||[]).map(x=>x.id+':'+x.status+':'+x.payout_reference)});
    if(panel.dataset.gmaWalletSig===adminSig)return;panel.dataset.gmaWalletSig=adminSig;panel.dataset.gmaWalletReady='1';
    const names=new Map((users||[]).map(x=>[x.id,x.full_name||x.id]));
    const total=(field)=>(wallets||[]).reduce((n,w)=>n+Number(w[field]||0),0);
    panel.innerHTML='<div class="member-module-heading"><p class="eyebrow">SECURE FINANCIAL OPERATIONS</p><h3>GMA Wallet & withdrawals</h3><p class="muted">Review requests, inspect balances and reconcile confirmed M-Pesa payouts. All balance changes are recorded by database functions.</p></div>'+
      '<div class="admin-overview-grid"><div class="admin-metric"><span>Available funds</span><strong>'+money(total('available_balance'))+'</strong></div><div class="admin-metric"><span>Pending funds</span><strong>'+money(total('pending_balance'))+'</strong></div><div class="admin-metric"><span>Reserved funds</span><strong>'+money(total('reserved_balance'))+'</strong></div><div class="admin-metric"><span>Wallet accounts</span><strong>'+(wallets||[]).length+'</strong></div></div>'+
      '<h4>Pending & approved withdrawal requests</h4><div class="data-list">'+((withdrawals||[]).length?(withdrawals||[]).map(w=>'<div class="data-item"><strong>'+money(w.amount)+' · '+esc(names.get(w.user_id)||w.user_id)+'</strong><small>'+esc(w.destination)+' · '+esc(w.status)+' · '+new Date(w.created_at).toLocaleString('en-KE')+'</small><div class="row-actions">'+(w.status==='pending'?'<button class="btn small" type="button" data-gma-wallet-decision="approved" data-id="'+w.id+'">Approve</button>':'')+'<button class="btn small ghost" type="button" data-gma-wallet-decision="rejected" data-id="'+w.id+'">Reject & release</button>'+(w.status==='approved'?'<button class="btn small" type="button" data-gma-wallet-decision="paid" data-id="'+w.id+'">Record confirmed payout</button>':'')+'</div></div>').join(''):'<p class="empty">No withdrawal requests awaiting action.</p>')+'</div>'+
      '<h4>Wallet accounts</h4><div class="data-list">'+((wallets||[]).map(w=>'<div class="data-item"><strong>'+esc(names.get(w.user_id)||w.user_id)+'</strong><small>Available '+money(w.available_balance)+' · Pending '+money(w.pending_balance)+' · Reserved '+money(w.reserved_balance)+'</small></div>').join('')||'<p class="empty">No wallet accounts.</p>')+'</div>'+
      '<h4>Recent financial ledger</h4><div class="data-list">'+((tx||[]).map(t=>'<div class="data-item"><strong>'+esc(names.get(t.user_id)||t.user_id)+' · '+esc(t.entry_type.replaceAll('_',' '))+' · '+money(t.amount)+'</strong><small>'+esc(t.description||'')+' · '+new Date(t.created_at).toLocaleString('en-KE')+'</small></div>').join('')||'<p class="empty">No ledger entries yet.</p>')+'</div>';
  }
  async function refresh(){if(busy)return;busy=true;try{await memberWallet();await adminWallet();}catch(e){console.warn('GMA wallet UI:',e);}finally{busy=false;}}
  document.addEventListener('submit',async e=>{
    if(e.target.id!=='gmaWalletWithdrawForm')return;
    e.preventDefault();e.stopImmediatePropagation();
    const form=e.target,button=form.querySelector('button[type="submit"]'),msg=$('#gmaWalletWithdrawMsg');
    const fd=new FormData(form),amount=Number(fd.get('amount')),phone=String(fd.get('phone')||'').trim();
    if(!Number.isFinite(amount)||amount<2000){msg.textContent='Minimum withdrawal is KSh 2,000.';return;}
    button.disabled=true;msg.textContent='Submitting secure withdrawal request…';
    try{const {data,error}=await db.rpc('gma_request_wallet_withdrawal',{p_amount:amount,p_phone:phone});if(error)throw error;msg.textContent='Request submitted. Funds are reserved. Reference: '+data;form.reset();await refresh();}
    catch(err){msg.textContent=err.message||'Withdrawal request failed.';button.disabled=false;}
  },true);
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-gma-wallet-decision]');if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();
    const decision=b.dataset.gmaWalletDecision;let receipt=null;
    if(decision==='paid'){receipt=prompt('Enter the confirmed M-Pesa payout receipt/reference. Only proceed after Safaricom confirms payment.');if(!receipt)return;}
    if(decision==='rejected'&&!confirm('Reject this withdrawal and return the reserved funds to the member?'))return;
    b.disabled=true;
    try{const {error}=await db.rpc('gma_admin_review_wallet_withdrawal',{p_withdrawal_id:b.dataset.id,p_decision:decision,p_payout_reference:receipt,p_payout_result:decision==='paid'?'Confirmed M-Pesa payout':decision==='rejected'?'Rejected by administrator':'Approved for M-Pesa payout'});if(error)throw error;alert(decision==='paid'?'Confirmed payout recorded.':decision==='rejected'?'Request rejected; reserved funds released.':'Request approved; funds remain reserved until payout.');await refresh();}
    catch(err){alert('Wallet action failed: '+(err.message||'Please try again.'));b.disabled=false;}
  },true);
  const observer=new MutationObserver(()=>{if(!$('#dashboard')||$('#dashboard').classList.contains('hidden'))return;refresh();});
  window.addEventListener('DOMContentLoaded',()=>{const target=$('#dashboard');if(target)observer.observe(target,{childList:true,subtree:true});});
  window.addEventListener('load',()=>{const target=$('#dashboard');if(target)observer.observe(target,{childList:true,subtree:true});refresh();});
  window.addEventListener('gma:wallet-refresh',refresh);
})();