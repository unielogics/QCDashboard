export function AgreementPageStyles() {
  return <style jsx global>{`
    .nda-page{min-height:100vh;background:var(--preview-background);color:var(--preview-ink);padding-bottom:112px}
    .nda-shell{width:min(1180px,100% - 40px);margin:48px auto 0}
    .nda-intro{max-width:920px;margin:0 auto 24px}
    .nda-eyebrow{margin:0 0 8px!important;color:var(--preview-accent)!important;font-size:12px!important;font-weight:650!important;text-transform:uppercase;letter-spacing:.1em}
    .nda-intro h1{font:600 34px/1.14 var(--preview-heading);margin:0 0 10px;letter-spacing:-.021em}
    .nda-intro>p:not(.nda-eyebrow){max-width:680px;margin:0;color:var(--preview-muted);line-height:1.55}
    .nda-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));max-width:650px;margin:24px 0 0;padding:3px;gap:3px;background:var(--preview-sunken);border:1px solid var(--preview-line);border-radius:8px}
    .nda-steps div{display:flex;align-items:center;gap:7px;padding:7px 10px;min-height:40px;color:var(--preview-muted);font-size:13px;font-weight:550;border-radius:4px}
    .nda-steps span{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:var(--preview-surface);border:1px solid var(--preview-line)}
    .nda-steps .active{color:var(--preview-accent-deep);background:var(--preview-surface);box-shadow:var(--preview-shadow)}
    .nda-steps .active span{background:var(--preview-accent);color:white;border-color:var(--preview-accent)}
    .nda-steps .done span{color:var(--preview-accent);border-color:#b3cbee;background:#eef3fb}
    .nda-card,.nda-review{max-width:920px;margin:0 auto;background:var(--preview-surface);border:1px solid var(--preview-line);border-radius:12px;box-shadow:var(--preview-shadow);padding:24px}
    .nda-card-head,.nda-review-head{display:flex;justify-content:space-between;align-items:start;gap:20px;margin-bottom:25px}
    .nda-card-head span,.nda-review-head span{color:var(--preview-accent);text-transform:uppercase;letter-spacing:.1em;font-size:11px;font-weight:650}
    .nda-card-head h2,.nda-review-head h2,.nda-complete h2{font:600 24px/1.25 var(--preview-heading);margin:5px 0 0}
    .nda-card-head p{font-size:12px;color:#748188}
    .nda-grid{display:grid;gap:15px}
    .nda-grid.two{grid-template-columns:1fr 1fr}
    .nda-grid.three{grid-template-columns:1fr 1fr 1fr}
    .nda-field{display:grid;gap:6px;margin-bottom:15px}
    .nda-field>span{font-size:10.5px;font-weight:850;text-transform:uppercase;letter-spacing:.65px;color:#526168}
    .nda-field input,.nda-field select{width:100%;box-sizing:border-box;height:46px;border:1px solid var(--preview-line-strong);border-radius:8px;padding:0 12px;background:var(--preview-surface);color:var(--preview-ink);font:inherit;font-size:14px;outline:none}
    .nda-field input:focus,.nda-field select:focus{border-color:var(--preview-accent);box-shadow:0 0 0 3px #d6e3f6}
    .nda-field input[aria-invalid="true"],.nda-field.invalid input,.nda-field.invalid select,.nda-table.invalid{border-color:#d44b4b!important;box-shadow:0 0 0 3px rgba(212,75,75,.08)}
    .nda-divider{height:1px;background:#e4eaec;margin:18px 0 23px}
    .nda-card h3,.nda-section-title h3{font:600 19px/1.3 var(--preview-heading);margin:0 0 14px}
    .nda-section-title{display:flex;justify-content:space-between;gap:24px;align-items:end}
    .nda-section-title>p{max-width:420px;color:#68767d;font-size:12.5px;line-height:1.5}
    .nda-warning{background:#fff8df;border:1px solid #e9d58d;border-radius:6px;padding:12px 14px;color:#65551e;font-size:12.5px;margin:12px 0}
    .nda-check{display:flex;gap:11px;align-items:flex-start;border:1px solid #d5dee1;background:#f8fafb;border-radius:6px;padding:13px;margin:12px 0;cursor:pointer}
    .nda-check:focus-within{border-color:var(--preview-accent);box-shadow:0 0 0 3px #d6e3f6}
    .nda-check input{width:17px;height:17px;margin-top:2px;accent-color:var(--preview-accent)}
    .nda-check span{display:grid;gap:3px;font-size:13px}
    .nda-check small{color:#68767d;line-height:1.45}
    .nda-table{border:1px solid #dce4e7;border-radius:7px;padding:12px}
    .nda-disclosure-group{display:grid;gap:6px;margin-top:14px}
    .nda-disclosure-label{font-size:12px;font-weight:800;color:#34444b}
    .nda-primary{width:100%;box-sizing:border-box;display:block;border:0;border-radius:8px;background:var(--preview-accent);color:#fff;font-weight:650;font-size:14px;text-align:center;text-decoration:none;padding:15px 20px;cursor:pointer;margin-top:20px}
    .nda-primary:hover:not(:disabled){background:var(--preview-accent-deep);color:#fff}
    .nda-primary:disabled{opacity:.48;cursor:not-allowed}
    .nda-error{border:1px solid #efb1b1;background:#fff1f1;color:#9f2525;border-radius:6px;padding:11px 13px;font-size:13px;margin-top:14px}
    .nda-inline-error{color:#a62d2d;font-size:12px;margin:-8px 0 14px}
    .nda-honeypot{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;opacity:0!important}
    .nda-review{max-width:1000px}
    .nda-review-head button{border:1px solid #cbd6d9;background:#fff;border-radius:6px;padding:9px 12px;font-weight:750;cursor:pointer}
    .nda-document{overflow:visible;border:1px solid #ccd7da;background:#fff;padding:clamp(20px,4vw,52px);font-family:Georgia,serif;line-height:1.65;color:#1b2529}
    .nda-document>h2{font-family:Georgia,serif;text-align:center;font-size:24px;text-transform:uppercase;margin-bottom:30px}
    .nda-document p{font-size:13.5px}
    .nda-doc-notice{font-family:Inter,sans-serif;background:#fff8df;border:1px solid #ead68d;padding:12px;font-size:12px;margin-bottom:24px}
    .nda-doc-section{margin-top:24px}
    .nda-doc-section h3{font-size:15px;margin:0 0 9px}
    .nda-doc-table-wrap{overflow-x:auto;overflow-y:visible}
    .nda-doc-table-wrap table{width:100%;border-collapse:collapse;font-family:Inter,sans-serif;font-size:11px}
    .nda-doc-table-wrap th,.nda-doc-table-wrap td{border:1px solid #bfcacc;padding:7px;text-align:left;vertical-align:top}
    .nda-document-end{display:flex;align-items:center;gap:12px;background:#e9f5f3;border:1px solid #b9dcd8;padding:13px 16px;margin-top:-1px}
    .nda-document-end>span{width:30px;height:30px;border-radius:50%;background:#176d69;color:#fff;display:grid;place-items:center;font-weight:800}
    .nda-document-end div{display:grid;gap:2px}
    .nda-document-end small{color:#5f7075}
    .nda-sign-card{margin-top:22px;background:#f8fafb;border:1px solid #d7e0e3;border-radius:8px;padding:22px}
    .nda-company-signature{border-bottom:1px solid #dbe3e5;padding-bottom:18px;margin-bottom:20px}
    .nda-standing-signature{font-family:cursive;font-size:30px;color:#123f45}
    .nda-company-signature small{color:#67767c}
    .nda-signature-wrap{display:grid;gap:8px;outline:none}
    .nda-signature-wrap.complete canvas{border-color:#58a49c!important}
    .nda-signature-wrap:focus{box-shadow:0 0 0 3px rgba(23,118,111,.1)}
    .nda-signature-wrap>div{display:flex;justify-content:space-between}
    .nda-signature-wrap button{border:0;background:none;color:#a62d2d;font-weight:750;cursor:pointer}
    .nda-signature-wrap canvas{display:block;width:100%!important;height:auto!important;max-width:100%!important;background:white!important;border-color:#bccace!important}
    .nda-sign-dock{position:sticky;bottom:12px;z-index:20;margin:18px -12px -18px;padding:12px;background:rgba(255,255,255,.96);border:1px solid #cfdadd;border-radius:8px;box-shadow:0 12px 36px rgba(15,35,39,.18);backdrop-filter:blur(10px)}
    .nda-requirements{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
    .nda-requirements button{display:flex;align-items:center;gap:7px;border:1px solid #d4dee1;background:#f7f9fa;color:#5a686e;padding:8px;border-radius:5px;font-size:11px;font-weight:750;cursor:pointer}
    .nda-requirements button span{width:18px;height:18px;border-radius:50%;display:grid;place-items:center}
    .nda-requirements button.ready{color:#14675f;border-color:#b4d8d4;background:#eef8f6}
    .nda-requirements button.ready span{background:#176d69;color:#fff}
    .nda-requirements button.missing span{background:#fff0d6;color:#986711}
    .nda-sign-dock .nda-primary{margin-top:10px}
    .nda-dock-error{color:#a62d2d;font-size:12px;margin-top:9px}
    .nda-complete{text-align:center;max-width:650px}
    .nda-complete-mark{width:56px;height:56px;border-radius:50%;background:#dff3e8;color:#147047;display:grid;place-items:center;font-size:28px;margin:0 auto 20px}
    .nda-complete>p:not(.nda-eyebrow){color:#5a686e;line-height:1.6}
    .nda-download-note{font-size:13px!important;color:#147047!important;font-weight:750}
    .nda-complete .nda-primary{max-width:320px;margin:24px auto 0}
    .nda-owner-notice{margin:0 0 20px;padding:12px 14px;border:1px solid var(--preview-line);background:var(--preview-sunken);border-radius:8px;color:var(--preview-muted);font-size:14px}
    .nda-owner-notice a,.nda-return{color:var(--preview-accent)}
    .nda-field input[readonly]{background:var(--preview-sunken)}
    .nda-return{display:inline-block;margin-top:16px}
    @media(max-width:760px){.nda-page{padding-bottom:180px}
    .nda-shell{margin-top:32px}
    .nda-intro h1{font-size:30px}
    .nda-steps{margin-top:20px}
    .nda-steps div{flex-wrap:wrap;gap:4px;padding:6px;font-size:11px}
    .nda-card,.nda-review{padding:18px}
    .nda-card-head,.nda-review-head,.nda-section-title{display:block}
    .nda-card-head p{margin-top:8px}
    .nda-grid.two,.nda-grid.three{grid-template-columns:1fr}
    .nda-document{padding:18px}
    .nda-document>h2{font-size:19px}
    .nda-sign-card{padding:15px}
    .nda-sign-dock{bottom:max(8px,env(safe-area-inset-bottom));margin:14px -8px -12px}
    .nda-requirements{grid-template-columns:1fr 1fr}
    .nda-requirements button{min-height:40px}
    .nda-signature-wrap canvas{min-height:150px}
    .nda-review-head button{margin-top:12px}}
  `}</style>;
}
