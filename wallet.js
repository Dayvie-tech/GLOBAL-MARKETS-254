/* GMA split-wallet UI: Campaign and Referral balances are isolated in the database. */
(() => {
  const cfg=window.GMA_CONFIG||{};
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient)return;
  const db=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
  const $=(s,r=document)=>r.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>'KSh '+Number(v||0).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2});
  let busy=false;
  async function user(){const {data,error}=await db.auth.getUser();if(error)throw error;return data.user;}
  const walletCard=(kind,label,available,reserved,minimum)=>'<section class="panel" style="padding:18px;margin:12px 0"><p class="eyebrow">'+label.toUpperCase()+' WALLET</p><div class="member-quick-grid"><div><strong>'+money(available)+'</strong><span>Available</span></div><div><strong>'+money(reserved)+'</strong><span>Reserved</span></div><div><strong>'+money(minimum)+'</strong><span>Minimum withdrawal</span></div></div><form class="gmaSplitWithdrawForm" data-wallet-type="'+kind+'"><label>Amount (KSh)<input name="amount" type="number" min="'+Number(minimum)+'" step="1" max="'+Math.floor(Number(available||0))+'" required placeholder="Minimum '+Number(minimum)+'"></label><label>M-Pesa phone number<input name="phone" type="tel" inputmode="tel" maxlength="16" required placeholder="0712345678 or 254712345678"></label><button class="btn" type="submit" '+(Number(available||0)<Number(minimum)?'disabled':'')+'>Withdraw from '+label+' Wallet</button><p class="form-msg" data-wallet-message role="status"></p></form></section>';
  async function memberWallet(){
    const u=await user();if(!u)return;
    const [{data:w,error:we},{data:tx,error:te},{data:ws,error:xe},{data:settings,error:se}]=await Promise.all([
      db.from('wallet_accounts').select('*').eq('user_id',u.id).maybeSingle(),
      db.from('wallet_transactions').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(100),
      db.from('withdrawals').select('*').eq('user_id',u.id).order('created_at',{ascending:false}).limit(50),
      db.from('gma_wallet_settings').select('campaign_minimum,referral_minimum').eq('id',1).maybeSingle()
    ]);
    if(we)throw we;if(te)throw te;if(xe)throw xe;if(se)throw se;
    const wallet=w||{campaign_available_balance:0,referral_available_balance:0,campaign_reserved_balance:0,referral_reserved_balance:0};
    const campaignMinimum=Number(settings?.campaign_minimum||200),referralMinimum=Number(settings?.referral_minimum||200);
    const earnings=$('[data-member-module="earnings"]');
    const sig=JSON.stringify({wallet,settings,tx:(tx||[]).map(x=>x.id+':'+x.created_at),ws:(ws||[]).map(x=>x.id+':'+x.status+':'+x.payout_reference)});
    if(earnings&&earnings.dataset.gmaWalletSig!==sig){
      earnings.dataset.gmaWalletSig=sig;earnings.dataset.gmaWalletReady='1';
      const nav=$('[data-member-tab="earnings"]');if(nav)nav.innerHTML='<span>KSh</span>GMA Wallet';
      const total=Number(wallet.campaign_available_balance||0)+Number(wallet.referral_available_balance||0);
      earnings.innerHTML='<div class="member-module-heading"><p class="eyebrow">YOUR MONEY · GMA WALLET</p><h3>Two independent wallets</h3><p class="muted">Campaign earnings and referral rewards are held separately. Withdrawing from one wallet never uses the other wallet’s funds.</p></div>'+
        '<div class="member-quick-grid"><div><strong>'+money(total)+'</strong><span>Combined available balance</span></div><div><strong>'+money(Number(wallet.campaign_reserved_balance||0)+Number(wallet.referral_reserved_balance||0))+'</strong><span>Combined reserved</span></div></div>'+
        '<div class="gma-member-wallet-grid">'+
          '<section class="gma-member-wallet-card gma-campaign-wallet"><p>CAMPAIGN WALLET</p><strong>'+money(wallet.campaign_available_balance)+'</strong><span>Available campaign earnings</span><small>Reserved: '+money(wallet.campaign_reserved_balance)+'</small></section>'+
          '<section class="gma-member-wallet-card gma-referral-wallet"><p>REFERRAL WALLET</p><strong>'+money(wallet.referral_available_balance)+'</strong><span>Available referral rewards</span><small>Reserved: '+money(wallet.referral_reserved_balance)+'</small></section>'+
        '</div>'+
        '<h4>Campaign wallet activity</h4><div class="data-list">'+((tx||[]).filter(t=>t.wallet_type==='campaign'||(!t.wallet_type&&t.entry_type!=='referral_bonus')).map(t=>'<div class="data-item"><strong>'+esc(t.entry_type.replaceAll('_',' '))+' · '+money(t.amount)+'</strong><small>'+esc(t.description||'Campaign wallet transaction')+' · '+new Date(t.created_at).toLocaleString('en-KE')+'</small></div>').join('')||'<p class="empty">No campaign wallet activity yet.</p>')+'</div>'+
        '<h4>Referral wallet activity</h4><div class="data-list">'+((tx||[]).filter(t=>t.wallet_type==='referral'||t.entry_type==='referral_bonus').map(t=>'<div class="data-item"><strong>'+esc(t.entry_type.replaceAll('_',' '))+' · '+money(t.amount)+'</strong><small>'+esc(t.description||'Referral wallet transaction')+' · '+new Date(t.created_at).toLocaleString('en-KE')+'</small></div>').join('')||'<p class="empty">No referral wallet activity yet.</p>')+'</div>';
    }
    const withdrawals=$('[data-member-module="withdrawals"]');
    if(withdrawals&&withdrawals.dataset.gmaWalletSig!==sig){
      withdrawals.dataset.gmaWalletSig=sig;withdrawals.dataset.gmaWalletReady='1';
      withdrawals.innerHTML='<div class="member-module-heading"><p class="eyebrow">PAYOUTS · M-PESA</p><h3>Separate wallet withdrawals</h3><p class="muted">Choose which wallet to withdraw from. Each wallet has its own minimum, balance and withdrawal history.</p></div>'+
        walletCard('campaign','Campaign',wallet.campaign_available_balance,wallet.campaign_reserved_balance,campaignMinimum)+
        walletCard('referral','Referral',wallet.referral_available_balance,wallet.referral_reserved_balance,referralMinimum)+
        '<h4>Withdrawal history</h4><div class="data-list">'+((ws||[]).length?ws.map(x=>'<div class="data-item"><strong>'+money(x.amount)+' · '+esc(x.wallet_type||'campaign')+' wallet · '+esc(x.status)+'</strong><small>M-Pesa · '+esc(x.destination)+' · '+new Date(x.created_at).toLocaleString('en-KE')+(x.payout_reference?' · Receipt '+esc(x.payout_reference):'')+'</small>'+(x.wallet_type==='referral'&&['pending','approved'].includes(x.status)&&!['submitting','submitted','paid'].includes(x.payout_result||'')?'<button class="btn small" type="button" data-gma-referral-retry="'+x.id+'">Retry direct Sandbox payout</button>':'')+'</div>').join(''):'<p class="empty">No withdrawal requests yet.</p>')+'</div>';
    }
  }
  async function adminWallet(){
    const u=await user();if(!u)return;
    const {data:profile,error:pe}=await db.from('profiles').select('role').eq('id',u.id).maybeSingle();
    if(pe||profile?.role!=='admin')return;
    const [{data:wallets,error:we},{data:tx,error:te},{data:users,error:ue},{data:withdrawals,error:xe},{data:settings,error:se}]=await Promise.all([
      db.from('wallet_accounts').select('*').order('updated_at',{ascending:false}),
      db.from('wallet_transactions').select('*').order('created_at',{ascending:false}).limit(200),
      db.from('profiles').select('id,full_name,role'),
      db.from('withdrawals').select('*').in('status',['pending','approved']).order('created_at',{ascending:false}),
      db.from('gma_wallet_settings').select('campaign_minimum,referral_minimum').eq('id',1).maybeSingle()
    ]);
    if(we)throw we;if(te)throw te;if(ue)throw ue;if(xe)throw xe;if(se)throw se;
    const panel=$('[data-admin-module="payouts"]');if(!panel)return;
    const sig=JSON.stringify({settings,wallets:(wallets||[]).map(x=>x.user_id+':'+x.campaign_available_balance+':'+x.referral_available_balance+':'+x.campaign_reserved_balance+':'+x.referral_reserved_balance),tx:(tx||[]).map(x=>x.id),withdrawals:(withdrawals||[]).map(x=>x.id+':'+x.status+':'+x.payout_reference)});
    if(panel.dataset.gmaWalletSig===sig)return;panel.dataset.gmaWalletSig=sig;panel.dataset.gmaWalletReady='1';
    const names=new Map((users||[]).map(x=>[x.id,x.full_name||x.id]));
    const sum=field=>(wallets||[]).reduce((n,w)=>n+Number(w[field]||0),0);
    panel.innerHTML='<div class="member-module-heading"><p class="eyebrow">SECURE FINANCIAL OPERATIONS</p><h3>Campaign & Referral Wallets</h3><p class="muted">Separate liabilities, independent withdrawal thresholds and wallet-specific payout records.</p></div>'+
      '<div class="admin-overview-grid"><div class="admin-metric"><span>Campaign available</span><strong>'+money(sum('campaign_available_balance'))+'</strong></div><div class="admin-metric"><span>Referral available</span><strong>'+money(sum('referral_available_balance'))+'</strong></div><div class="admin-metric"><span>Campaign reserved</span><strong>'+money(sum('campaign_reserved_balance'))+'</strong></div><div class="admin-metric"><span>Referral reserved</span><strong>'+money(sum('referral_reserved_balance'))+'</strong></div></div>'+
      '<h4>Independent withdrawal minimums</h4><form id="gmaWalletMinimumForm" class="panel" style="padding:16px"><label>Campaign wallet minimum (KSh)<input name="campaign_minimum" type="number" min="1" step="0.01" required value="'+Number(settings?.campaign_minimum||200)+'"></label><label>Referral wallet minimum (KSh)<input name="referral_minimum" type="number" min="1" step="0.01" required value="'+Number(settings?.referral_minimum||200)+'"></label><button class="btn small" type="submit">Save independent minimums</button><p class="form-msg" id="gmaWalletMinimumMsg" role="status"></p></form>'+
      '<h4>Pending & approved withdrawals</h4><div class="data-list">'+((withdrawals||[]).length?withdrawals.map(w=>'<div class="data-item"><strong>'+money(w.amount)+' · '+esc(w.wallet_type||'campaign')+' wallet · '+esc(names.get(w.user_id)||w.user_id)+'</strong><small>'+esc(w.destination)+' · '+esc(w.status)+' · '+new Date(w.created_at).toLocaleString('en-KE')+'</small><div class="row-actions">'+(w.status==='pending'?'<button class="btn small" type="button" data-gma-wallet-decision="approved" data-id="'+w.id+'">Approve</button>':'')+'<button class="btn small ghost" type="button" data-gma-wallet-decision="rejected" data-id="'+w.id+'">Reject & release</button>'+(w.status==='approved'?'<button class="btn small" type="button" data-gma-wallet-decision="paid" data-id="'+w.id+'">Record confirmed payout</button>':'')+'</div></div>').join(''):'<p class="empty">No withdrawal requests awaiting action.</p>')+'</div>'+
      '<h4>Member wallet balances</h4><div class="data-list">'+((wallets||[]).map(w=>'<div class="data-item"><strong>'+esc(names.get(w.user_id)||w.user_id)+'</strong><small>Campaign: '+money(w.campaign_available_balance)+' available · '+money(w.campaign_reserved_balance)+' reserved | Referral: '+money(w.referral_available_balance)+' available · '+money(w.referral_reserved_balance)+' reserved</small></div>').join('')||'<p class="empty">No wallet accounts.</p>')+'</div>'+
      '<h4>Recent financial ledger</h4><div class="data-list">'+((tx||[]).map(t=>'<div class="data-item"><strong>'+esc(names.get(t.user_id)||t.user_id)+' · '+esc(t.wallet_type||'legacy')+' · '+esc(t.entry_type.replaceAll('_',' '))+' · '+money(t.amount)+'</strong><small>'+esc(t.description||'')+' · '+new Date(t.created_at).toLocaleString('en-KE')+'</small></div>').join('')||'<p class="empty">No ledger entries yet.</p>')+'</div>';
  }
  async function refresh(){if(busy)return;busy=true;try{await memberWallet();await adminWallet();}catch(e){console.warn('GMA split wallet UI:',e);}finally{busy=false;}}
  document.addEventListener('submit',async e=>{
    if(e.target.id==='gmaWalletMinimumForm'){
      e.preventDefault();e.stopImmediatePropagation();
      const form=e.target,msg=$('#gmaWalletMinimumMsg'),button=form.querySelector('button[type="submit"]'),fd=new FormData(form);
      button.disabled=true;msg.textContent='Saving wallet minimums…';
      try{const {error}=await db.rpc('gma_admin_set_wallet_minimums',{p_campaign_minimum:Number(fd.get('campaign_minimum')),p_referral_minimum:Number(fd.get('referral_minimum'))});if(error)throw error;msg.textContent='Independent withdrawal minimums updated.';await refresh();}
      catch(err){msg.textContent=err.message||'Could not update minimums.';button.disabled=false;}
      return;
    }
    const form=e.target.closest('.gmaSplitWithdrawForm');if(!form)return;
    e.preventDefault();e.stopImmediatePropagation();
    const button=form.querySelector('button[type="submit"]'),msg=form.querySelector('[data-wallet-message]');
    const fd=new FormData(form),amount=Number(fd.get('amount')),phone=String(fd.get('phone')||'').trim(),walletType=form.dataset.walletType;
    button.disabled=true;msg.textContent='Submitting secure withdrawal request…';
    try{
      const {data,error}=await db.rpc('gma_request_wallet_withdrawal',{p_amount:amount,p_phone:phone,p_wallet_type:walletType});
      if(error)throw error;
      form.reset();
      if(walletType==='referral'){
        msg.textContent='Referral withdrawal saved. Initiating direct Safaricom Sandbox payout…';
        const {data:payout,error:payoutError}=await db.functions.invoke('daraja-b2c-payout',{body:{withdrawal_id:data}});
        if(payoutError)throw payoutError;
        if(payout?.ok)msg.textContent='Referral payout submitted directly to Safaricom Sandbox. Waiting for the payment callback. Reference: '+data;
        else msg.textContent='Referral request saved, but automatic Sandbox submission needs attention: '+(payout?.provider_message||payout?.error||'Check the Daraja Sandbox credentials and function logs.')+' Reference: '+data;
      }else{
        msg.textContent='Campaign withdrawal request submitted for administrator review. Funds reserved. Reference: '+data;
      }
      await refresh();
    }catch(err){msg.textContent=err.message||'Withdrawal request failed.';button.disabled=false;}
  },true);
  document.addEventListener('click',async e=>{
    const retry=e.target.closest('[data-gma-referral-retry]');
    if(retry){
      e.preventDefault();e.stopImmediatePropagation();retry.disabled=true;retry.textContent='Submitting…';
      try{
        const {data,error}=await db.functions.invoke('daraja-b2c-payout',{body:{withdrawal_id:retry.dataset.gmaReferralRetry}});
        if(error)throw error;
        if(data?.ok)alert('Referral payout submitted to Safaricom Sandbox. Waiting for callback.');
        else alert('Sandbox payout was not submitted: '+(data?.provider_message||data?.error||'Check the Sandbox configuration.'));
        await refresh();
      }catch(err){alert('Could not retry referral payout: '+(err.message||'Please try again.'));retry.disabled=false;retry.textContent='Retry direct Sandbox payout';}
      return;
    }
    const b=e.target.closest('[data-gma-wallet-decision]');if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();
    const decision=b.dataset.gmaWalletDecision;let receipt=null;
    if(decision==='paid'){receipt=prompt('Enter the confirmed M-Pesa payout receipt/reference. Only proceed after Safaricom confirms payment.');if(!receipt)return;}
    if(decision==='rejected'&&!confirm('Reject this withdrawal and return the reserved funds to its original wallet?'))return;
    b.disabled=true;
    try{const {error}=await db.rpc('gma_admin_review_wallet_withdrawal',{p_withdrawal_id:b.dataset.id,p_decision:decision,p_payout_reference:receipt,p_payout_result:decision==='paid'?'Confirmed M-Pesa payout':decision==='rejected'?'Rejected by administrator':'Approved for M-Pesa payout'});if(error)throw error;alert(decision==='paid'?'Confirmed payout recorded.':decision==='rejected'?'Request rejected; funds returned to the original wallet.':'Request approved; funds remain reserved until payout.');await refresh();}
    catch(err){alert('Wallet action failed: '+(err.message||'Please try again.'));b.disabled=false;}
  },true);
  const observer=new MutationObserver(()=>{if(!$('#dashboard')||$('#dashboard').classList.contains('hidden'))return;refresh();});
  window.addEventListener('DOMContentLoaded',()=>{const target=$('#dashboard');if(target)observer.observe(target,{childList:true,subtree:true});});
  window.addEventListener('load',()=>{const target=$('#dashboard');if(target)observer.observe(target,{childList:true,subtree:true});refresh();});
  window.addEventListener('gma:wallet-refresh',refresh);
})();