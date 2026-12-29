"use client";

import { useState } from "react";

export function FieldIdentity({ es, onPhoto }: { es: boolean; onPhoto: (photo: File) => void }) {
  const [kind, setKind] = useState("");
  const [error, setError] = useState("");
  return <fieldset style={{border:0,padding:0,minWidth:0,display:"grid",gap:10,margin:"12px 0"}}>
    <legend>{es ? "Identificación para revisión" : "Photo ID for review"}</legend>
    <label className="application-room-field">
      {es ? "Tipo de identificación" : "Identification type"}
      <select value={kind} onChange={e=>{setKind(e.target.value);setError("");}} style={{minHeight:48,fontSize:16}}>
        <option value="">{es ? "Seleccione su identificación" : "Select your ID"}</option>
        <option value="drivers-license">{es ? "Licencia de conducir" : "Driver’s license"}</option>
        <option value="state-id">{es ? "Identificación estatal" : "State ID"}</option>
        <option value="passport">{es ? "Pasaporte" : "Passport"}</option>
      </select>
    </label>
    {kind && <label className="application-room-field">
      {es ? "Fotografíe el frente o la página con foto. Revise antes de subir." : "Take a clear photo of the front or photo page. Review it before uploading."}
      <input type="file" accept="image/jpeg,image/png,image/heic,image/heif" capture="environment" onChange={e=>{
        const photo = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (!photo) return;
        const extension = ({ "image/jpeg":"jpg","image/png":"png","image/heic":"heic","image/heif":"heif" } as Record<string,string>)[photo.type];
        if(!extension || !photo.size){setError(es?"Elija una imagen válida.":"Choose a valid image.");return;}
        setError("");
        onPhoto(new File([photo], kind + "-" + photo.lastModified + "." + extension, {type:photo.type,lastModified:photo.lastModified}));
      }}/>
    </label>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
