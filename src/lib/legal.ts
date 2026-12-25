// Single source of truth for the in-app legal documents (Terms +
// Privacy + Funding/AI/Communications/Platform Disclosure).
//
// When the documents are revised:
//   1. Bump TERMS_VERSION / PRIVACY_VERSION / DISCLOSURE_VERSION to the
//      new effective date — AND the same three constants in the backend,
//      qcbackend app/services/user_acknowledgment.py: the backend copy is
//      what decides whether a login is current.
//   2. Replace the body copy below.
//   3. Update the sibling QCWeb file `src/lib/legal-content.ts` in
//      lockstep — the marketing site duplicates this prose by design.
//   4. Existing user acceptances stay attached to the version they
//      accepted — every team login is re-prompted by AcknowledgmentGate on
//      their next visit, because /auth/me.needs_acknowledgment flips.
//
// Privacy v1.2 (Effective 2026-09-02) explains per-file Plaid Assets and Statements
// selection, product-specific collection, refresh, and retained evidence.
// Privacy v1.3.1 and Terms and Disclosure v1.2.1 (Effective 2026-12-25) update
// the mailing address and align the bank disclosures with the public policy.

// A UTC timestamp distinguishes this translation revision from earlier copies on the same date.
export const TERMS_VERSION = "2026-12-25T22:18:28Z";
export const PRIVACY_VERSION = "2026-12-25T22:18:28Z";
export const DISCLOSURE_VERSION = "2026-12-25T22:18:28Z";

// Short legal entity name surfaced in UI strings (consent checkbox label, etc.)
export const COMPANY_NAME = "Qualified Commercial LLC";

// Documents are stored as section arrays so the UI can render them with
// consistent typography and so future updates don't require re-templating.
export interface LegalSection {
  heading?: string;
  paragraphs: string[];
}

export interface LegalDocument {
  title: string;
  effectiveDate: string;
  preamble?: string;
  sections: LegalSection[];
}

// ---------------------------------------------------------------------------
// Privacy Policy and Financial Privacy Notice — v1.3.1 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const PRIVACY_POLICY: LegalDocument = {
  title: "Privacy Policy and Financial Privacy Notice",
  effectiveDate: "December 25, 2026",
  preamble:
    'Qualified Commercial LLC ("Qualified Commercial", "we", "us", or "our"), a New Jersey limited liability company. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.3.1.',
  sections: [
    {
      heading: "Plain-English Summary",
      paragraphs: [
        "Qualified Commercial LLC does not sell lead information or borrower information. We use information to operate the platform, communicate about accounts and funding files, conduct internal file review, prepare lender packages, support AI-assisted workflows, and submit validated packages to selected lending companies or authorized service providers. Certain advertising and analytics tools may be considered targeted advertising or sharing under some privacy laws; opt-out options are described below.",
      ],
    },
    {
      heading: "1. Scope",
      paragraphs: [
        "This Privacy Policy and Financial Privacy Notice explains how Qualified Commercial LLC collects, uses, protects, retains, and discloses information through the QualifiedCommercial website, web portal, mobile applications, messaging tools, e-signature flows, AI-assisted funding tools, agent/realtor workflows, and related services. It applies to borrowers, business owners, guarantors, real estate professionals, brokers, agents, internal users, and other users of the platform.",
        "This policy is intended to cover personal information, financial information, nonpublic personal information, documents uploaded to a funding file, communications, consent records, device data, and related operational records. It should be read together with the Terms and Conditions, Funding/AI/Communications Disclosure, and Signature Authorization Packet.",
      ],
    },
    {
      heading: "2. Information We Collect",
      paragraphs: [
        "Account information, including name, business name, email address, phone number, role, login information, contact preferences, and account status.",
        "Funding file information, including property address, loan purpose, requested amount, estimated values, bank statements, entity documents, tax documents, financial documents, credit-related information, identity information, real estate documents, and other information supplied by a user, agent, realtor, broker, or authorized representative.",
        "Connected business bank information, when a user chooses to link an account through Plaid, Inc., including the financial institution name, account name and last four digits, and the product-specific information selected for that funding file. Plaid Assets may provide account identity, balances, and up to 210 days of transaction history for an underwriting Asset Report. Plaid Statements may provide available bank-produced statement PDF files for a requested range of up to twenty-four months. A file may use either product or both.",
        "Bank connection authorization records, including the disclosure text shown, its version, the date and time of authorization, IP address, device information, and the identity of the person who authorized the connection.",
        "Credit authorization and underwriting information, including consent records, credit pull authorization status, internal file review results, AI-generated observations, underwriting notes, lender package status, and lender responses.",
        "Payment and credit card authorization information, including authorized amount, payment purpose, card brand, last four digits, expiration month/year, payment token or processor reference, billing information, and authorization/audit records. We do not intentionally store CVV/CVC codes and should not store full raw card numbers in the QualifiedCommercial database.",
        "Communications information, including emails, SMS/text messages, mobile push notifications, in-app messages, chat transcripts, call notes, support tickets, delivery statuses, opt-in and opt-out records, and campaign/notification logs.",
        "Device and usage information, including IP address, browser, operating system, mobile device type, app version, time zone, pages/screens viewed, session data, clicks, consent events, and system logs.",
        "Advertising and analytics information, including cookie identifiers, pixel events, ad interactions, source/medium/campaign data, retargeting audiences, conversion events, and aggregated analytics from tools such as Meta/Facebook, Google Ads, and similar platforms.",
        "Real estate professional lead/client information uploaded by a realtor, broker, or agent, including lead/contact details, client notes, task status, file stage, communications, and delegated AI pipeline instructions.",
        "E-signature records, including document version, signer identity, signature method, checkbox confirmations, IP address, device data, timestamp, audit trail, final PDF, certificate of completion, and document hash or integrity record.",
      ],
    },
    {
      heading: "3. How We Use Information",
      paragraphs: [
        "To create, maintain, and secure user accounts and funding files.",
        "To verify identity, authority, consent, and eligibility to use the platform.",
        "To conduct internal file review, AI-assisted analysis, document validation, scenario review, and preliminary funding assessment.",
        "To prepare, organize, and submit validated lender packages to selected third-party lending companies, funding partners, processors, underwriters, and service providers for real underwriting and funding review.",
        "To obtain, document, and retain authorizations for credit card payments, hard credit pulls, file sharing, electronic signatures, electronic records, SMS/email/push communications, and related account notices.",
        "To communicate by email, SMS/text message, phone, push notification, in-app message, and other channels about accounts, pending files, document requests, signatures, funding updates, platform activity, and service announcements.",
        "To support realtor, broker, and agent workflows, including AI pipeline delegation, task tracking, client engagement, and file preparation.",
        "To provide customer support, troubleshooting, security monitoring, fraud prevention, compliance review, and audit records.",
        "To improve the platform, train internal workflows, measure performance, analyze conversion activity, debug errors, and develop new features.",
        "To run advertising, retargeting, measurement, attribution, and audience management through tools such as Meta/Facebook and Google Ads, subject to opt-out rights and applicable law.",
        "To comply with law, enforce agreements, respond to lawful requests, protect rights, investigate misuse, and defend claims.",
      ],
    },
    {
      heading: "4. AI Underwriting and Automated Assistance",
      paragraphs: [
        "QualifiedCommercial uses AI-assisted tools to review files, identify missing information, produce observations, support underwriting preparation, help agents manage pipelines, and generate internal or borrower-facing communications. AI output may be incomplete, inaccurate, delayed, inconsistent, or based on limited information. AI output is not a final loan approval, final underwriting decision, legal advice, tax advice, appraisal, valuation, commitment to lend, or servicing instruction.",
        "Final lending decisions, loan terms, approvals, denials, credit conditions, rate locks, document conditions, and post-closing servicing are controlled by the applicable lender, funding company, servicer, or other third party. Qualified Commercial LLC does not represent that every projection, scenario, internal term, prequalification, or AI-generated recommendation will close as projected.",
      ],
    },
    {
      heading: "5. How We Share Information",
      paragraphs: [
        "We do not sell borrower, lead, or realtor-uploaded client information for money. We do not use realtor-uploaded leads to independently solicit or compete for that client outside the relationship and file purpose provided to us by the realtor, broker, or agent, except where the client independently contacts us, law requires action, or the realtor/client relationship has been separately authorized.",
        "We may disclose information as follows:",
        "To selected lending companies, funding partners, processors, underwriters, credit/reporting vendors, and service providers when a funding package is validated, authorized, or ready for underwriting review.",
        "To service providers that help operate the platform, including cloud hosting, AWS infrastructure, Twilio, AWS End User Messaging, or another messaging provider for text message delivery, email delivery, payment processing, analytics, identity verification, document generation, e-signature, customer support, and security vendors.",
        "To Plaid, Inc. (\"Plaid\") when a user chooses to connect a business bank account. Plaid acts on the user's behalf to retrieve the Assets data, Statement PDFs, or both that are selected for the funding file and authorized by the user. Plaid collects the login information entered into Plaid's own connection window, together with account identifiers, authorized account and product information, and device information. Those login credentials are not received or stored by Qualified Commercial. Plaid is an independent controller of the information it collects, and Plaid's use of that information is governed by Plaid's End User Privacy Policy at https://plaid.com/legal/#end-user-privacy-policy rather than by this policy.",
        "To Meta/Facebook, Google Ads, and similar advertising/analytics platforms for retargeting, conversion tracking, analytics, and campaign measurement. These activities may be considered targeted advertising or sharing under some privacy laws even though we do not sell information for money.",
        "To realtors, brokers, agents, or authorized representatives associated with a client file, when needed to manage the file, complete tasks, communicate with the client, or process a funding request.",
        "To comply with law, legal process, regulatory inquiry, lender or investor review, fraud/security investigation, dispute resolution, or rights enforcement.",
        "In connection with a merger, financing, reorganization, sale, assignment, or transfer of business assets, subject to reasonable confidentiality and legal requirements.",
      ],
    },
    {
      heading: "6. Financial Privacy Notice",
      paragraphs: [
        "Because the platform supports commercial and real estate financing workflows, we treat financial and nonpublic personal information with heightened care.",
        "Everyday business purposes (operating accounts, processing funding files, preparing lender packages, responding to authorized requests, maintaining records): Yes, we share. You cannot limit this sharing where it is needed to provide the service, complete the funding workflow, comply with law, or protect the platform.",
        "With selected lenders, funding partners, credit/reporting vendors, processors, underwriters, and service providers for underwriting and funding review: Yes, when authorized or needed for a file. You may stop using the service or withdraw consent before submission when possible, but withdrawal may prevent funding review.",
        "For our own marketing, retargeting, conversion measurement, and platform improvement: Yes, limited to permitted uses. You may opt out of marketing emails, SMS marketing, push notifications, cookies, and targeted advertising as described below.",
        "Connecting a bank account is optional. A user may upload bank-produced statement PDFs instead, including when an institution does not support Plaid Statements, and we can process a funding file using the evidence available for review.",
        "For each funding file, authorized staff select Plaid Assets, Plaid Statements, or both, and the user sees and authorizes the selected scope before connecting. The connection is read-only and cannot move funds, initiate payments, or create charges. Plaid Assets may provide balances and up to 210 days of transaction history for an underwriting Asset Report. Plaid Statements may provide available bank-produced Statement PDFs for a requested range of up to twenty-four months.",
        "Selected information may refresh approximately every thirty days while the applicable product remains enabled and the bank remains connected. Information retrieved through Plaid is stored with the funding file and may be reviewed by the same AI-assisted and human underwriting tools used for uploaded evidence. Plaid's own collection is governed by its End User Privacy Policy at https://plaid.com/legal/#end-user-privacy-policy, and Plaid maintains end-user controls at https://my.plaid.com.",
        "A user may ask us to disconnect a linked bank account at any time by emailing support@qualifiedcommercial.com. Disconnection or disabling a product stops future retrieval for that connection or product. Evidence already retrieved remains part of the funding file as described under Data Retention.",
        "With nonaffiliated companies for their independent marketing unrelated to your funding request: No.",
        "Realtor-uploaded leads or client contacts sold to unrelated third parties: No, we do not sell those leads or contacts.",
      ],
    },
    {
      heading: "7. Communications, SMS, Email, and Push Notifications",
      paragraphs: [
        "We send two distinct kinds of text message and we treat them as two distinct permissions. Account and application messages relate to a funding file you or your representative opened: secure links to connect a bank account, document requests, signature requests, status updates, and security or login messages. Promotional and marketing messages are announcements of new loan programs, rate updates, and offers. Agreeing to one does not agree you to the other, and each is asked for on its own checkbox.",
        "Providing a mobile number, creating an account, accepting an invitation, starting a funding file, or using the platform does not by itself enroll anyone in text messages. We send account and application text messages only after the owner of the mobile number gives separate, affirmative consent through an unchecked transactional SMS control. SMS consent is optional and is not a condition of purchase, applying for funding, receiving funding, or using the platform; email remains available for required file communications.",
        "We send marketing text messages only where the recipient has given prior express written consent by ticking a separate unchecked control specific to marketing messages. Consent to receive marketing text messages is not a condition of purchase, of applying for funding, or of receiving any service from us. You can decline it and still use everything we offer.",
        "Message frequency varies. Message and data rates may apply. Reply STOP to any message to unsubscribe, and you will receive one confirmation that no further messages will be sent. Reply HELP to any message, or email support@qualifiedcommercial.com, for help. Carriers are not liable for delayed or undelivered messages.",
        "No mobile information, phone number, or SMS consent is sold, rented, or shared with third parties or affiliates for their own marketing or promotional purposes. Phone numbers and consent records are shared only with the messaging providers who deliver the messages on our behalf, and those providers are contractually restricted to that purpose alone. Consent to receive text messages from us is never transferred to any other party.",
        "Where a Qualified Commercial representative collects your consent in person, we record who obtained it, the exact wording you agreed to, the date and time, and the network address of the device it was entered on. You may ask us for a copy of that record, or ask us to delete your number, at any time by contacting support@qualifiedcommercial.com.",
        "Opting out of text messages does not opt you out of email. Transactional and account emails continue as long as you have an active file with us, because they carry things like document and signature requests that the file cannot proceed without. You may unsubscribe from marketing emails using the unsubscribe link in any of them. Mobile push notifications are controlled through your device or app settings.",
      ],
    },
    {
      heading: "8. Cookies, Pixels, Retargeting, and Advertising",
      paragraphs: [
        "We may use cookies, pixels, SDKs, tags, and similar technologies from Meta/Facebook, Google Ads, analytics providers, and other partners to measure traffic, understand use of the platform, improve campaigns, attribute conversions, and show retargeting ads. Retargeting ads may appear in a user's social media feed, search results, display placements, or other digital channels after interacting with QualifiedCommercial.",
        "These technologies may process device identifiers, IP address, browser information, event data, pages/screens visited, and campaign identifiers. We do not use these tools to sell lead information or realtor-uploaded client lists. Users can control cookies through browser settings, device settings, platform opt-outs, ad preference tools, or by contacting us at the email listed in this policy.",
      ],
    },
    {
      heading: "9. Security and Encryption",
      paragraphs: [
        "We use administrative, technical, and physical safeguards designed to protect information, including encryption in transit and at rest where appropriate, access controls, role-based permissions, authentication controls, logging, monitoring, backups, and vendor review. No system can be guaranteed completely secure. Users are responsible for protecting their login credentials, devices, email accounts, and phone numbers.",
        "We may use AWS and other infrastructure providers. The platform may experience downtime, latency, interrupted access, data delays, message delays, or degraded performance due to AWS outages, third-party vendor issues, maintenance, cybersecurity events, internet outages, mobile carrier issues, or other conditions beyond our control.",
      ],
    },
    {
      heading: "10. Sensitive Data and Data Minimization",
      paragraphs: [
        "We seek to minimize sensitive information where possible. However, funding files, credit authorizations, bank statements, tax records, identity documents, entity documents, property documents, and other uploaded records may contain sensitive information needed to evaluate, prepare, or submit a funding package. We use encryption and access controls for such records and limit access to authorized personnel, representatives, service providers, and selected lending parties who need the information for the funding workflow.",
        "Payment card data should be handled through tokenized or hosted payment providers when possible. We do not intentionally store CVV/CVC codes after authorization and should not store full raw card numbers in platform databases or signed PDFs.",
      ],
    },
    {
      heading: "11. Data Retention",
      paragraphs: [
        "We retain information for as long as reasonably necessary to operate the platform, maintain account and funding records, comply with legal and regulatory obligations, support lender or investor review, document authorizations, resolve disputes, enforce agreements, prevent fraud, and maintain audit trails. Retention periods may vary by record type, lender requirement, law, and business need.",
      ],
    },
    {
      heading: "12. User Choices and Rights",
      paragraphs: [
        "Access or correction requests may be sent to support@qualifiedcommercial.com.",
        "Users may request deletion of certain account information, subject to legal, security, transactional, funding, audit, lender, regulatory, and record-retention requirements.",
        "Users may opt out of marketing emails through unsubscribe links where provided.",
        "Users may opt out of any SMS program at any time by replying STOP. Opting out of SMS does not close a funding file; required communications can continue by email.",
        "Users may control mobile push notifications through device or app settings.",
        "Users may manage cookies and retargeting through browser/device settings and ad platform preference tools.",
        "Withdrawal of a required non-SMS authorization may prevent us from continuing a funding file, submitting a package to lenders, or providing the feature covered by that authorization.",
      ],
    },
    {
      heading: "13. Children",
      paragraphs: [
        "The platform is intended for business, real estate, funding, and professional use by adults. It is not directed to children under 13, and we do not knowingly collect personal information from children under 13.",
      ],
    },
    {
      heading: "14. Changes to This Policy",
      paragraphs: [
        "We may update this policy from time to time. The version and effective date above identify the current policy. Continued use of the platform after an update means the user accepts the updated policy, except where additional notice or consent is required by law.",
      ],
    },
    {
      heading: "15. Contact",
      paragraphs: [
        "Questions, requests, opt-out instructions, or privacy concerns may be sent to Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// TODO(compliance-review-es): Spanish translation of the Privacy Policy —
// AI-assisted translation, NOT YET reviewed by a native-Spanish-speaking
// compliance reviewer. Do not treat as legally equivalent to the English
// version until reviewed and this TODO is removed.
export const PRIVACY_POLICY_ES: LegalDocument = {
  title: "Política de privacidad y Aviso de privacidad financiera",
  effectiveDate: "25 de diciembre de 2026",
  preamble:
    'Qualified Commercial LLC ("Qualified Commercial", "nosotros", "nos" o "nuestro"), una sociedad de responsabilidad limitada de Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.3.1.',
  sections: [
    {
      heading: "Resumen en lenguaje sencillo",
      paragraphs: [
        "Qualified Commercial LLC no vende información sobre posibles clientes ni prestatarios. Usamos la información para operar la plataforma, comunicarnos sobre las cuentas y los expedientes de financiamiento, revisar los expedientes internamente, preparar la documentación para los prestamistas, facilitar procesos asistidos por inteligencia artificial (IA) y enviar los paquetes de documentos validados a las entidades de crédito seleccionadas o a proveedores de servicios autorizados. Según algunas leyes de privacidad, el uso de ciertas herramientas de publicidad y análisis puede considerarse publicidad dirigida o intercambio de datos. Más adelante se explican las opciones para excluirse de estas prácticas.",
      ],
    },
    {
      heading: "1. Alcance",
      paragraphs: [
        "Esta Política de privacidad y Aviso de privacidad financiera explica cómo Qualified Commercial LLC recopila, usa, protege, conserva y divulga información a través del sitio web de QualifiedCommercial, el portal web, las aplicaciones móviles, las herramientas de mensajería, los procesos de firma electrónica, las herramientas de financiamiento asistidas por IA, los procesos de trabajo de agentes y profesionales inmobiliarios y los servicios relacionados. Se aplica a prestatarios, propietarios de negocios, garantes, profesionales inmobiliarios, corredores, agentes, usuarios internos y demás usuarios de la plataforma.",
        "Esta política tiene por objeto abarcar información personal, información financiera, información personal no pública, documentos que se suben a un expediente de financiamiento, comunicaciones, registros de consentimiento, datos de dispositivos y registros operativos relacionados. Debe leerse junto con los Términos y condiciones, la Divulgación sobre financiamiento, IA y comunicaciones y el Paquete de autorización de firma.",
      ],
    },
    {
      heading: "2. Información que recopilamos",
      paragraphs: [
        "Datos de la cuenta, como nombre, nombre del negocio, dirección de correo electrónico, número de teléfono, función del usuario, datos de inicio de sesión, preferencias de contacto y estado de la cuenta.",
        "Información del expediente de financiamiento, como dirección del inmueble, finalidad del préstamo, monto solicitado, valores estimados, estados de cuenta bancarios, documentos de la entidad, documentos fiscales y financieros, información crediticia y de identidad, documentos inmobiliarios y otros datos proporcionados por un usuario, agente, profesional inmobiliario, corredor o representante autorizado.",
        "Si el usuario opta por vincular una cuenta bancaria comercial mediante Plaid, Inc., recopilamos el nombre de la institución financiera, el nombre y los últimos cuatro dígitos de la cuenta y los datos específicos del producto seleccionado para ese expediente de financiamiento. Plaid Assets puede proporcionar datos de identificación de la cuenta, saldos y hasta 210 días de historial de transacciones para elaborar un informe de activos destinado a la evaluación crediticia. Plaid Statements puede proporcionar los estados de cuenta disponibles, emitidos por el banco en formato PDF, para un período solicitado de hasta veinticuatro meses. En cada expediente se puede usar uno de los dos productos o ambos.",
        "Registros de autorización de conexión bancaria, incluidos el texto de la divulgación que se mostró, su versión, la fecha y hora de la autorización, la dirección IP, la información del dispositivo y la identidad de la persona que autorizó la conexión.",
        "Información sobre las autorizaciones de consulta de crédito y la evaluación crediticia, incluidos los registros de consentimiento, el estado de la autorización para consultar el historial crediticio, los resultados de la revisión interna del expediente, las observaciones generadas por IA, las notas de evaluación, el estado de la documentación para el prestamista y las respuestas de los prestamistas.",
        "Información sobre autorizaciones de pago y de uso de tarjetas de crédito, como el monto autorizado, el motivo del pago, la marca de la tarjeta, sus últimos cuatro dígitos, el mes y año de vencimiento, el identificador de pago (token) o la referencia del procesador, los datos de facturación y los registros de autorización y auditoría. No almacenamos deliberadamente códigos CVV/CVC y no debemos guardar números completos de tarjetas sin procesar en la base de datos de QualifiedCommercial.",
        "Información sobre comunicaciones, incluidos correos electrónicos, mensajes de texto (SMS), notificaciones automáticas en dispositivos móviles, mensajes dentro de la aplicación, transcripciones de chats, notas de llamadas, solicitudes de asistencia, estados de entrega, registros de altas y bajas y registros de campañas y notificaciones.",
        "Datos del dispositivo y del uso de la plataforma, como dirección IP, navegador, sistema operativo, tipo de dispositivo móvil, versión de la aplicación, zona horaria, páginas o pantallas consultadas, datos de sesión, clics, acciones de consentimiento y registros del sistema.",
        "Información publicitaria y de análisis, como identificadores de cookies, eventos registrados por píxeles, interacciones con anuncios, datos de fuente, medio y campaña, públicos de campañas de reorientación publicitaria, eventos de conversión y datos de análisis agregados de herramientas como Meta/Facebook, Google Ads y plataformas similares.",
        "Información de posibles clientes o clientes de profesionales inmobiliarios que un profesional inmobiliario, corredor o agente sube a la plataforma. Incluye datos del posible cliente o contacto, notas sobre el cliente, estado de las tareas, etapa del expediente, comunicaciones e instrucciones delegadas a la IA para gestionar los expedientes en curso.",
        "Registros de firma electrónica, incluidos la versión del documento, la identidad del firmante, el método de firma, las confirmaciones mediante casillas de verificación, la dirección IP, los datos del dispositivo, la fecha y hora, el historial de auditoría, el PDF final, el certificado de finalización y la huella digital (hash) del documento u otro registro de integridad.",
      ],
    },
    {
      heading: "3. Cómo usamos la información",
      paragraphs: [
        "Para crear, mantener y proteger las cuentas de usuario y los expedientes de financiamiento.",
        "Para verificar la identidad, las facultades, el consentimiento y el cumplimiento de los requisitos para usar la plataforma.",
        "Para realizar revisiones internas de expedientes, análisis asistidos por IA, validaciones de documentos, revisiones de escenarios y evaluaciones preliminares de financiamiento.",
        "Para preparar, organizar y enviar paquetes de documentos validados a entidades de crédito externas, socios de financiamiento, procesadores, analistas de crédito y proveedores de servicios seleccionados, a fin de que realicen la evaluación crediticia y la revisión de financiamiento propiamente dichas.",
        "Para obtener, documentar y conservar las autorizaciones relativas a pagos con tarjeta de crédito, consultas de crédito que pueden afectar el puntaje crediticio, intercambio de expedientes, firmas electrónicas, registros electrónicos, comunicaciones por SMS, correo electrónico o notificaciones automáticas y avisos relacionados con la cuenta.",
        "Para comunicarnos por correo electrónico, mensajes de texto (SMS), teléfono, notificaciones automáticas, mensajes dentro de la aplicación y otros canales acerca de cuentas, expedientes pendientes, solicitudes de documentos, firmas, novedades del financiamiento, actividad de la plataforma y avisos de servicio.",
        "Para facilitar el trabajo de profesionales inmobiliarios, corredores y agentes, incluida la delegación a la IA de la gestión de expedientes en curso, el seguimiento de tareas, la interacción con los clientes y la preparación de expedientes.",
        "Para prestar asistencia al cliente, resolver problemas, supervisar la seguridad, prevenir el fraude, revisar el cumplimiento normativo y mantener registros de auditoría.",
        "Para mejorar la plataforma, entrenar los sistemas que intervienen en los procesos internos, medir el rendimiento, analizar las conversiones, corregir errores y desarrollar nuevas funciones.",
        "Para gestionar la publicidad, la reorientación publicitaria, la medición, la atribución y los públicos mediante herramientas como Meta/Facebook y Google Ads, con sujeción a los derechos de exclusión y a la legislación aplicable.",
        "Para cumplir la ley, hacer cumplir los acuerdos, atender solicitudes legítimas, proteger derechos, investigar usos indebidos y defendernos de reclamaciones.",
      ],
    },
    {
      heading: "4. Evaluación crediticia con IA y asistencia automatizada",
      paragraphs: [
        "QualifiedCommercial utiliza herramientas asistidas por IA para revisar expedientes, detectar información faltante, formular observaciones, facilitar la preparación de la evaluación crediticia, ayudar a los agentes a gestionar los expedientes en curso y generar comunicaciones internas o dirigidas a los prestatarios. Los resultados de la IA pueden ser incompletos, inexactos o contradictorios, llegar con retraso o basarse en información limitada. No constituyen una aprobación definitiva de préstamo, una decisión crediticia final, asesoramiento legal o fiscal, una tasación, una valoración, un compromiso de otorgar crédito ni una instrucción para administrar un préstamo.",
        "El prestamista, la entidad de financiamiento, el administrador del préstamo u otro tercero correspondiente controla las decisiones finales de crédito, los términos de los préstamos, las aprobaciones, las denegaciones, las condiciones crediticias, la fijación de tasas, los requisitos de documentación y la administración del préstamo después del cierre. Qualified Commercial LLC no asegura que todas las proyecciones, escenarios, condiciones internas, precalificaciones o recomendaciones de la IA se concreten al cierre según lo previsto.",
      ],
    },
    {
      heading: "5. Cómo compartimos la información",
      paragraphs: [
        "No vendemos a cambio de dinero información de prestatarios, datos de posibles clientes ni información de clientes subida por un profesional inmobiliario. No usamos los datos de posibles clientes que sube un profesional inmobiliario para captar por nuestra cuenta a ese cliente o competir por él fuera de la relación y la finalidad del expediente que nos indicó el profesional inmobiliario, corredor o agente. Se exceptúan los casos en que el cliente nos contacta por iniciativa propia, la ley exige que actuemos o la relación entre el profesional inmobiliario y el cliente se ha autorizado por separado.",
        "Podemos divulgar información de las siguientes maneras.",
        "A entidades de crédito, socios de financiamiento, procesadores, analistas de crédito, proveedores de servicios de crédito o de informes y otros proveedores de servicios seleccionados cuando el paquete de financiamiento se haya validado, esté autorizado o esté listo para la evaluación crediticia.",
        "A los proveedores que ayudan a operar la plataforma. Entre ellos se encuentran los proveedores de alojamiento en la nube, infraestructura de AWS, entrega de mensajes de texto mediante Twilio, AWS End User Messaging u otro servicio de mensajería, entrega de correo electrónico, procesamiento de pagos, análisis, verificación de identidad, generación de documentos, firma electrónica, atención al cliente y seguridad.",
        "A Plaid, Inc. («Plaid») cuando el usuario opta por conectar una cuenta bancaria comercial. Plaid actúa en nombre del usuario para obtener los datos de Plaid Assets, los estados de cuenta en PDF de Plaid Statements o ambos, según lo seleccionado para el expediente y autorizado por el usuario. Plaid recopila los datos de acceso que se introducen en su propia ventana de conexión, junto con los identificadores de cuenta, la información autorizada sobre las cuentas y los productos y la información del dispositivo. Qualified Commercial no recibe ni almacena esas credenciales. Plaid es responsable independiente del tratamiento de los datos que recopila. El uso que hace Plaid de esos datos se rige por su Política de privacidad del usuario final, disponible en https://plaid.com/legal/#end-user-privacy-policy, y no por esta política.",
        "A Meta/Facebook, Google Ads y plataformas similares de publicidad y análisis para la reorientación publicitaria, el seguimiento de conversiones, el análisis y la medición de campañas. Algunas leyes de privacidad pueden considerar estas actividades publicidad dirigida o intercambio de datos, aunque no vendamos información a cambio de dinero.",
        "A profesionales inmobiliarios, corredores, agentes o representantes autorizados vinculados al expediente de un cliente cuando sea necesario para gestionarlo, completar tareas, comunicarse con el cliente o tramitar una solicitud de financiamiento.",
        "Para cumplir la ley, atender procedimientos legales, consultas de organismos reguladores o revisiones de prestamistas o inversionistas, investigar fraudes o incidentes de seguridad, resolver disputas o hacer valer derechos.",
        "En relación con una fusión, financiamiento, reorganización, venta, cesión o transferencia de activos empresariales, con sujeción a requisitos razonables de confidencialidad y a las exigencias legales.",
      ],
    },
    {
      heading: "6. Aviso de privacidad financiera",
      paragraphs: [
        "Dado que la plataforma facilita los procesos de financiamiento comercial e inmobiliario, tratamos con especial cuidado la información financiera y la información personal no pública.",
        "Para fines comerciales cotidianos, como administrar cuentas, tramitar expedientes de financiamiento, preparar documentación para prestamistas, responder a solicitudes autorizadas y conservar registros, sí compartimos información. No puede limitar este intercambio cuando sea necesario para prestar el servicio, completar el proceso de financiamiento, cumplir la ley o proteger la plataforma.",
        "Sí compartimos información con prestamistas, socios de financiamiento, proveedores de servicios de crédito o de informes, procesadores, analistas de crédito y proveedores de servicios seleccionados para la evaluación crediticia y la revisión del financiamiento cuando esté autorizado o sea necesario para un expediente. Puede dejar de usar el servicio o retirar su consentimiento antes del envío cuando sea posible, pero esto podría impedir la revisión del financiamiento.",
        "Sí compartimos información para nuestras propias actividades de mercadotecnia, reorientación publicitaria, medición de conversiones y mejora de la plataforma, únicamente para los usos permitidos. Puede optar por no recibir correos electrónicos o SMS de mercadotecnia ni notificaciones automáticas y rechazar las cookies y la publicidad dirigida según se explica más adelante.",
        "Conectar una cuenta bancaria es opcional. El usuario puede subir en su lugar estados de cuenta en PDF emitidos por el banco, incluso si su institución no admite Plaid Statements. Podemos tramitar un expediente de financiamiento con la documentación disponible para su revisión.",
        "Para cada expediente de financiamiento, el personal autorizado selecciona Plaid Assets, Plaid Statements o ambos. Antes de conectar la cuenta, el usuario ve y autoriza el alcance seleccionado. La conexión es de solo lectura y no permite mover fondos, iniciar pagos ni generar cargos. Plaid Assets puede proporcionar saldos y hasta 210 días de historial de transacciones para elaborar un informe de activos destinado a la evaluación crediticia. Plaid Statements puede proporcionar los estados de cuenta disponibles, emitidos por el banco en PDF, para un período solicitado de hasta veinticuatro meses.",
        "La información seleccionada puede actualizarse aproximadamente cada treinta días mientras el producto correspondiente siga habilitado y la cuenta bancaria permanezca conectada. La información obtenida a través de Plaid se guarda en el expediente de financiamiento y puede revisarse mediante las mismas herramientas de evaluación crediticia, tanto humanas como asistidas por IA, que se utilizan para la documentación subida a la plataforma. La recopilación de datos por parte de Plaid se rige por su Política de privacidad del usuario final, disponible en https://plaid.com/legal/#end-user-privacy-policy. Plaid ofrece controles para los usuarios finales en https://my.plaid.com.",
        "El usuario puede pedirnos en cualquier momento que desconectemos una cuenta bancaria vinculada escribiendo a support@qualifiedcommercial.com. Al desconectar una cuenta o deshabilitar un producto, se deja de obtener información a través de esa conexión o producto. La documentación ya obtenida seguirá formando parte del expediente de financiamiento según se explica en la sección «Retención de datos».",
        "No compartimos información con empresas no afiliadas para que realicen actividades de mercadotecnia por cuenta propia y sin relación con su solicitud de financiamiento.",
        "No vendemos a terceros ajenos al proceso los datos de posibles clientes ni los contactos de clientes que suben los profesionales inmobiliarios.",
      ],
    },
    {
      heading: "7. Comunicaciones, SMS, correo electrónico y notificaciones automáticas",
      paragraphs: [
        "Enviamos dos tipos de mensajes de texto y solicitamos un permiso distinto para cada uno. Los mensajes sobre la cuenta y la solicitud se refieren a un expediente de financiamiento que abrió usted o su representante e incluyen enlaces seguros para conectar una cuenta bancaria, solicitudes de documentos y de firmas, actualizaciones de estado y mensajes de seguridad o de inicio de sesión. Los mensajes promocionales y de mercadotecnia incluyen anuncios de nuevos programas de préstamos, actualizaciones de tasas y ofertas. Aceptar un tipo de mensaje no implica aceptar el otro. Cada uno tiene su propia casilla de consentimiento.",
        "Proporcionar un número móvil, crear una cuenta, aceptar una invitación, iniciar un expediente de financiamiento o usar la plataforma no inscribe por sí solo a nadie en mensajes de texto. Enviamos mensajes de texto sobre la cuenta y la solicitud únicamente después de que el titular del número móvil otorgue su consentimiento afirmativo y por separado mediante un control de SMS transaccional sin marcar. El consentimiento SMS es opcional y no es condición para comprar, solicitar o recibir financiamiento ni usar la plataforma. El correo electrónico sigue disponible para las comunicaciones necesarias del expediente.",
        "Enviamos mensajes de texto de mercadotecnia únicamente cuando el destinatario ha otorgado su consentimiento expreso previo por escrito al marcar un control separado y sin marcar específico para esos mensajes. El consentimiento para recibir mensajes de texto de mercadotecnia no es condición para comprar, solicitar financiamiento ni recibir ninguno de nuestros servicios. Puede negarse y seguir utilizando todo lo que ofrecemos.",
        "La frecuencia de los mensajes varía. Pueden aplicarse tarifas de mensajes y datos. Para darse de baja, responda STOP a cualquier mensaje. Recibirá una única confirmación de que no se enviarán más mensajes. Para obtener ayuda, responda HELP a cualquier mensaje o escriba a support@qualifiedcommercial.com. Los operadores de telefonía no son responsables de los mensajes que se retrasen o no se entreguen.",
        "No se vende, alquila ni comparte información de teléfonos móviles, números de teléfono ni consentimientos para recibir SMS con terceros o afiliados para sus propios fines de mercadotecnia o promoción. Los números de teléfono y los registros de consentimiento solo se comparten con los proveedores de mensajería que entregan los mensajes en nuestro nombre y que, por contrato, solo pueden usarlos con ese fin. El consentimiento para recibir nuestros mensajes de texto nunca se transfiere a ninguna otra parte.",
        "Cuando un representante de Qualified Commercial obtiene su consentimiento en persona, registramos quién lo obtuvo, el texto exacto que usted aceptó, la fecha y hora y la dirección de red del dispositivo en el que se registró. En cualquier momento puede solicitar una copia de ese registro o pedirnos que eliminemos su número escribiendo a support@qualifiedcommercial.com.",
        "Darse de baja de los mensajes de texto no cancela los correos electrónicos. Mientras tenga un expediente activo con nosotros, seguirá recibiendo correos electrónicos transaccionales y sobre su cuenta, ya que contienen, entre otras cosas, solicitudes de documentos y firmas sin las cuales el trámite no puede avanzar. Puede darse de baja de los correos de mercadotecnia mediante el enlace de cancelación incluido en cualquiera de ellos. Las notificaciones automáticas del dispositivo móvil se controlan desde la configuración del dispositivo o de la aplicación.",
      ],
    },
    {
      heading: "8. Cookies, píxeles, reorientación publicitaria y anuncios",
      paragraphs: [
        "Podemos usar cookies, píxeles, kits de desarrollo de software (SDK), etiquetas y tecnologías similares de Meta/Facebook, Google Ads, proveedores de análisis y otros socios para medir el tráfico, entender el uso de la plataforma, mejorar las campañas, atribuir conversiones y mostrar anuncios dirigidos a visitantes anteriores. Después de que un usuario interactúe con QualifiedCommercial, estos anuncios pueden aparecer entre las publicaciones de sus redes sociales, en los resultados de búsqueda, en espacios de publicidad gráfica o en otros canales digitales.",
        "Estas tecnologías pueden procesar identificadores de dispositivos, direcciones IP, información del navegador, datos de eventos, páginas o pantallas visitadas e identificadores de campañas. No usamos estas herramientas para vender información de posibles clientes ni listas de clientes cargadas por agentes inmobiliarios. Los usuarios pueden controlar las cookies mediante la configuración del navegador o dispositivo, las opciones de exclusión de la plataforma, las herramientas de preferencias de anuncios o escribiéndonos a la dirección de correo electrónico indicada en esta política.",
      ],
    },
    {
      heading: "9. Seguridad y cifrado",
      paragraphs: [
        "Aplicamos medidas administrativas, técnicas y físicas diseñadas para proteger la información, como el cifrado en tránsito y en reposo cuando corresponde, controles de acceso, permisos según la función, controles de autenticación, registros de actividad, supervisión, copias de seguridad y evaluación de proveedores. No se puede garantizar que ningún sistema sea completamente seguro. Los usuarios son responsables de proteger sus credenciales de inicio de sesión, dispositivos, cuentas de correo electrónico y números de teléfono.",
        "Podemos utilizar AWS y otros proveedores de infraestructura. La plataforma puede quedar fuera de servicio, experimentar latencia, interrupciones del acceso, demoras en los datos o mensajes o una disminución del rendimiento debido a interrupciones de AWS, problemas con proveedores externos, mantenimiento, incidentes de ciberseguridad, interrupciones de internet, problemas con los operadores de telefonía móvil u otras circunstancias fuera de nuestro control.",
      ],
    },
    {
      heading: "10. Datos sensibles y minimización de datos",
      paragraphs: [
        "Procuramos reducir al mínimo la información sensible siempre que sea posible. Sin embargo, los expedientes de financiamiento, las autorizaciones de crédito, los estados de cuenta bancarios, los registros fiscales, los documentos de identidad, de entidades y de propiedades y otros registros cargados pueden contener información sensible necesaria para evaluar, preparar o presentar una solicitud de financiamiento con su documentación. Usamos cifrado y controles de acceso para estos registros y limitamos el acceso al personal autorizado, representantes, proveedores de servicios y partes seleccionadas que intervienen en el préstamo y necesitan la información para el proceso de financiamiento.",
        "Siempre que sea posible, los datos de tarjetas de pago deben gestionarse a través de proveedores de pagos que utilicen tokens o que alojen el proceso de pago. No almacenamos intencionalmente códigos CVV/CVC después de la autorización y no debemos almacenar números de tarjeta completos sin procesar en las bases de datos de la plataforma ni en archivos PDF firmados.",
      ],
    },
    {
      heading: "11. Retención de datos",
      paragraphs: [
        "Conservamos la información durante el tiempo razonablemente necesario para operar la plataforma, mantener los registros de las cuentas y del financiamiento, cumplir las obligaciones legales y regulatorias, facilitar la revisión de prestamistas o inversionistas, documentar autorizaciones, resolver controversias, hacer cumplir acuerdos, prevenir el fraude y mantener registros de auditoría. Los plazos de conservación pueden variar según el tipo de registro, los requisitos del prestamista, la ley y las necesidades comerciales.",
      ],
    },
    {
      heading: "12. Opciones y derechos de los usuarios",
      paragraphs: [
        "Las solicitudes de acceso o corrección pueden enviarse a support@qualifiedcommercial.com.",
        "Los usuarios pueden solicitar que se elimine cierta información de la cuenta, con sujeción a los requisitos legales, de seguridad, transaccionales, de financiamiento, de auditoría, de los prestamistas, regulatorios y de conservación de registros.",
        "Los usuarios pueden darse de baja de los correos electrónicos de mercadotecnia mediante los enlaces de cancelación cuando se proporcionen.",
        "Los usuarios pueden darse de baja de cualquier programa de SMS en cualquier momento respondiendo STOP. Darse de baja de los SMS no cierra el expediente de financiamiento. Las comunicaciones necesarias pueden continuar por correo electrónico.",
        "Los usuarios pueden controlar las notificaciones automáticas de sus dispositivos móviles desde la configuración del dispositivo o de la aplicación.",
        "Los usuarios pueden gestionar las cookies y la publicidad dirigida a visitantes anteriores desde la configuración del navegador o dispositivo y las herramientas de preferencias de las plataformas publicitarias.",
        "Retirar una autorización obligatoria distinta de la de SMS puede impedirnos continuar con un expediente de financiamiento, presentar la documentación a los prestamistas o proporcionar la función a la que se refiere esa autorización.",
      ],
    },
    {
      heading: "13. Menores de edad",
      paragraphs: [
        "La plataforma está destinada a adultos para fines comerciales, inmobiliarios, profesionales y de financiamiento. No está dirigida a menores de 13 años y no recopilamos a sabiendas información personal de menores de 13 años.",
      ],
    },
    {
      heading: "14. Cambios en esta política",
      paragraphs: [
        "Podemos actualizar esta política periódicamente. La versión y la fecha de entrada en vigor indicadas arriba identifican la política vigente. Seguir usando la plataforma después de una actualización significa que el usuario acepta la política actualizada, salvo que la ley exija otra notificación o un consentimiento adicional.",
      ],
    },
    {
      heading: "15. Contacto",
      paragraphs: [
        "Puede enviar preguntas, solicitudes, instrucciones para darse de baja o inquietudes sobre privacidad a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, o por correo electrónico a support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Terms and Conditions — v1.2.1 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const TERMS_AND_CONDITIONS: LegalDocument = {
  title: "Terms and Conditions",
  effectiveDate: "December 25, 2026",
  preamble:
    "Qualified Commercial LLC, formed in New Jersey. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.2.1. These Terms contain limitations of liability, user responsibility requirements, electronic communication consent, AI limitations, payment authorization terms, service availability limits, arbitration and class action waiver provisions. Please read them carefully before using the platform.",
  sections: [
    {
      heading: "1. Acceptance of Terms",
      paragraphs: [
        "These Terms and Conditions are a binding agreement between the user and Qualified Commercial LLC. By creating an account, accessing the platform, using the mobile application, inviting a client, uploading a document, delegating tasks to AI, signing electronically, authorizing communications, submitting a funding file, or otherwise using QualifiedCommercial, the user agrees to these Terms.",
        "If a user acts on behalf of a company, borrower, client, guarantor, realtor, broker, agent, or other organization, the user represents that they have authority to bind that person or organization and to provide information, consents, documents, and instructions through the platform.",
      ],
    },
    {
      heading: "2. Description of Services",
      paragraphs: [
        "QualifiedCommercial provides a technology platform for commercial and real estate funding workflows. The platform may include client intake, document collection, AI-assisted file review, internal file audit, task management, realtor/broker/agent pipeline tools, mobile notifications, e-signature workflows, payment authorization workflows, communication tools, lender package preparation, and submission of validated packages to selected third-party lending companies or funding partners.",
        "Unless a separate written agreement states otherwise, Qualified Commercial LLC is not the lender, loan servicer, credit bureau, consumer reporting agency, appraiser, title company, settlement agent, insurance provider, tax advisor, attorney, CPA, or post-closing loan servicing customer support provider.",
      ],
    },
    {
      heading: "3. Eligibility and Account Responsibility",
      paragraphs: [
        "Users must provide accurate, current, and complete information.",
        "Users must maintain the confidentiality of login credentials, devices, email accounts, and phone numbers used for verification.",
        "Users must promptly update account information and funding file information if it changes.",
        "Users may not impersonate another person, upload unauthorized information, misuse the platform, interfere with security, or attempt to access files without permission.",
        "Users are responsible for activity under their accounts, including activity by employees, assistants, team members, contractors, or authorized representatives.",
      ],
    },
    {
      heading: "4. Funding Files, Lender Packages, and No Guarantee of Approval",
      paragraphs: [
        "Funding projections, estimated loan terms, AI-generated observations, internal underwriting scenarios, payment estimates, rate assumptions, leverage estimates, HUD estimates, DSCR/LTV/LTC calculations, and similar outputs are preliminary and informational. They are not final approvals, commitments to lend, rate locks, binding term sheets, appraisals, valuations, legal opinions, tax advice, or guarantees of closing.",
        "Final approval, pricing, conditions, credit decisions, documentation requirements, valuation treatment, rate locks, exceptions, funding, and servicing are controlled by the applicable lender, lending company, funding partner, servicer, investor, or third-party provider. Loan projections and internal terms may not close as projected due to market changes, credit changes, collateral issues, rate changes, lender overlays, property conditions, third-party delays, document delays, borrower delays, human delays to lock rates, or other factors.",
      ],
    },
    {
      heading: "5. AI Assistance and User Supervision",
      paragraphs: [
        "QualifiedCommercial may use AI-assisted systems to analyze information, identify missing documents, help prepare packages, draft communications, support underwriting review, summarize files, manage workflow, and assist realtors/brokers/agents. AI can make mistakes. AI may produce incomplete, inaccurate, outdated, inconsistent, or inappropriate results. Users must review AI output before relying on it, sending it, submitting it, or using it in a funding file.",
        "AI does not replace human review, lender underwriting, legal review, tax review, professional judgment, or user responsibility. Users remain responsible for verifying information, supervising delegated tasks, correcting errors, confirming consents, and determining whether a file is ready for lender submission.",
      ],
    },
    {
      heading: "6. Realtor, Broker, Agent, and Professional User Obligations",
      paragraphs: [
        "Realtors, brokers, agents, and other professional users are responsible for maintaining their client relationships, securing authority to upload client information, obtaining required consents, supervising the AI pipeline, reviewing delegated tasks, verifying communications, and ensuring that their use of the platform complies with real estate, lending, advertising, privacy, professional, and consumer protection obligations that apply to them.",
        "QualifiedCommercial will not sell realtor-uploaded leads or client contacts, and will not attempt to make business with those clients outside the relationship provided by the realtor, broker, or agent, except where the client independently contacts QualifiedCommercial, a separate authorization is provided, the relationship is no longer applicable, or law requires action. QualifiedCommercial may communicate with such clients as needed to operate the platform, complete tasks delegated by the professional user, obtain documents/signatures, process funding files, and submit authorized lender packages.",
      ],
    },
    {
      heading: "7. Qualified Commercial Customer Care SMS Program",
      paragraphs: [
        "The Qualified Commercial Customer Care SMS Program sends transactional account and funding-file communications, including appointment confirmations and reminders, secure access and verification links, bank-connection requests, document and e-signature requests, missing-item notices, file and lender-package status updates, security alerts, and replies to support requests. Promotional messages, including program announcements, rate updates, and offers, belong to a separate marketing program with separate consent.",
        "Providing a mobile number, creating an account, accepting an invitation, starting a funding file, or using the platform does not enroll a person in either text message program. We enroll a mobile number only after the owner of that number gives separate, affirmative consent through an unchecked control for the applicable program. Selecting the Customer Care control does not select the marketing control. SMS consent is optional and is not a condition of purchase, applying for funding, receiving funding, or using any part of the platform; required file communications can continue by email.",
        "Where a QualifiedCommercial representative collects consent during an in-person visit, the person who answers the mobile number must be the one who ticks the boxes or who states their agreement to the representative, and we record the exact wording shown, the representative who obtained it, the date and time, and the network address of the device used. A representative may not enrol a number on someone else's behalf without that person's express agreement.",
        "Message frequency varies according to account and funding-file activity. Message and data rates may apply. Reply STOP to unsubscribe, and one confirmation message will follow. Reply HELP for help, or contact support@qualifiedcommercial.com. Carriers are not liable for delayed or undelivered messages. Text messages are delivered by Twilio, AWS End User Messaging, or another messaging provider acting only on our behalf.",
        "No mobile information, phone number, SMS opt-in data, or SMS consent is sold, rented, or shared with third parties or affiliates for their own marketing or promotional purposes. We disclose mobile information only to service providers that deliver and support our messaging program, and only for that operational purpose. Consent to receive text messages from us is never transferred to another party.",
        "Unsubscribing from text messages does not unsubscribe you from email. Account and file-related email continues while a file is active, because it carries requests the file cannot proceed without. Marketing email carries an unsubscribe link in every message. Push notifications are controlled in your device or app settings.",
      ],
    },
    {
      heading: "8. Electronic Records and E-Signatures",
      paragraphs: [
        "Users consent to conduct transactions electronically, receive electronic records, sign documents electronically, and receive copies through the platform or email. Electronic signatures, checkbox acknowledgments, typed names, drawn signatures, click-to-sign actions, OTP confirmations, and similar actions may be treated as signatures, consents, authorizations, and records.",
        "The platform may capture signer name, email, phone, user ID, IP address, device/browser, timestamp, consent language, document version, signature method, audit trail, and final document hash. Users may request paper copies or withdraw electronic consent by contacting QualifiedCommercial, but withdrawal may delay or prevent continued platform use, signature completion, credit authorization, payment authorization, or lender package submission.",
      ],
    },
    {
      heading: "9. Credit Pulls, File Review, and Lender Sharing",
      paragraphs: [
        "Internal file review may include reviewing information supplied by the user, realtor, broker, agent, borrower, guarantor, or authorized representative. Internal file review is not necessarily a hard credit inquiry. A hard credit pull requires a separate authorization. When a user authorizes a hard credit pull, the user authorizes QualifiedCommercial, its credit/reporting provider, and selected lending parties to obtain consumer reports, credit reports, and related credit information for funding review, underwriting, processing, placement, servicing, or related permissible purposes. A hard credit inquiry may appear on a credit report and may affect a credit score.",
        "When a funding file is validated and ready for real underwriting, QualifiedCommercial may submit the lending package, documents, and related information to selected third-party lenders, lending companies, funding partners, processors, underwriters, credit/reporting vendors, and service providers as authorized or necessary for the funding workflow.",
      ],
    },
    {
      heading: "10. Payment and Credit Card Authorization",
      paragraphs: [
        "If a user provides payment information or signs a credit card authorization, the user authorizes QualifiedCommercial or its payment processor to charge the authorized payment method for the amounts, purposes, timing, and terms disclosed in the applicable authorization or platform screen. Payment card data should be processed using tokenized or hosted payment methods where possible. QualifiedCommercial does not intentionally store CVV/CVC codes and should not store full raw card numbers in platform databases or signed PDFs.",
        "Users are responsible for ensuring that payment information is accurate and that they are authorized to use the payment method. Fees, refunds, reversals, chargebacks, and cancellations are governed by the applicable payment authorization, platform terms, and any separate written agreement.",
      ],
    },
    {
      heading: "11. Privacy, Data Protection, and Advertising",
      paragraphs: [
        "Use of the platform is subject to the Privacy Policy and Financial Privacy Notice. QualifiedCommercial does not sell borrower information or realtor-uploaded lead information for money. QualifiedCommercial may use service providers such as AWS, Twilio, AWS End User Messaging, email providers, payment processors, e-signature/document tools, Meta/Facebook, Google Ads, analytics providers, and similar vendors to operate, secure, communicate, advertise, retarget, measure, and improve the platform.",
        "Retargeting ads may appear in a user's social media feed, search results, display placements, or other digital channels. Some privacy laws may treat certain retargeting or analytics activities as sharing or targeted advertising even when no information is sold for money. Users can review opt-out choices in the Privacy Policy.",
      ],
    },
    {
      heading: "12. Service Availability and Third-Party Systems",
      paragraphs: [
        "The platform may rely on AWS, internet service providers, mobile carriers, SMS providers, email providers, payment processors, app stores, AI providers, credit/reporting providers, lenders, and other third parties. QualifiedCommercial does not guarantee uninterrupted, error-free, secure, or real-time availability. The platform may experience downtime, delays, outages, message failures, data sync issues, degraded performance, or loss of access due to maintenance, vendor outage, AWS outage, cyber event, carrier issue, internet failure, software defect, or circumstances beyond QualifiedCommercial's control.",
      ],
    },
    {
      heading: "13. Prohibited Uses",
      paragraphs: [
        "Submitting false, misleading, unauthorized, incomplete, or fraudulent information.",
        "Uploading client, borrower, guarantor, or lead information without proper authority or consent.",
        "Using the platform to make unlawful credit, lending, housing, advertising, or discriminatory decisions.",
        "Bypassing security, scraping data, reverse engineering, disrupting operations, or attempting unauthorized access.",
        "Using AI output without appropriate human review where the result affects a client, borrower, funding file, lender package, payment, or legal/compliance obligation.",
        "Sending spam, unlawful texts, unlawful calls, deceptive communications, or messages without required consent.",
      ],
    },
    {
      heading: "14. Intellectual Property",
      paragraphs: [
        "QualifiedCommercial, its software, workflow design, AI pipeline features, templates, interfaces, text, graphics, branding, logos, and platform materials are owned by Qualified Commercial LLC or its licensors. Users receive a limited, revocable, nonexclusive, nontransferable right to use the platform for authorized purposes only.",
      ],
    },
    {
      heading: "15. Disclaimers",
      paragraphs: [
        "The platform is provided on an \"as is\" and \"as available\" basis. To the maximum extent permitted by law, QualifiedCommercial disclaims warranties of merchantability, fitness for a particular purpose, title, non-infringement, uninterrupted access, error-free operation, accuracy of AI output, funding approval, rate availability, lender acceptance, closing, profitability, valuation accuracy, or post-closing servicing support.",
      ],
    },
    {
      heading: "16. Limitation of Liability",
      paragraphs: [
        "To the maximum extent permitted by law, QualifiedCommercial will not be liable for indirect, incidental, special, consequential, exemplary, punitive, lost profit, lost revenue, lost opportunity, loss of goodwill, data loss, business interruption, financing denial, loan delay, rate change, servicing issue, third-party lender decision, AI error, messaging delay, or outage damages. QualifiedCommercial's total liability for any claim will not exceed the amount paid by the user to QualifiedCommercial for the service giving rise to the claim during the three months before the event, or one hundred dollars if no amount was paid, unless a different limit is required by law.",
      ],
    },
    {
      heading: "17. Indemnification",
      paragraphs: [
        "Users agree to defend, indemnify, and hold harmless QualifiedCommercial, its owners, officers, employees, contractors, service providers, and affiliates from claims, losses, liabilities, damages, costs, and expenses arising from user content, unauthorized uploads, inaccurate information, misuse of the platform, violation of these Terms, violation of law, client disputes, consent failures, professional obligations, payment disputes, or reliance on AI output without proper review.",
      ],
    },
    {
      heading: "18. Governing Law, Arbitration, and Class Action Waiver",
      paragraphs: [
        "These Terms are governed by the laws of New Jersey, without regard to conflict-of-law rules. Before filing a claim, the parties agree to attempt informal resolution by written notice sent to support@qualifiedcommercial.com or the mailing address listed above.",
        "Except for small claims, intellectual property, injunctive relief, or claims that cannot legally be arbitrated, disputes will be resolved by binding individual arbitration administered by the American Arbitration Association or a comparable arbitration provider selected by QualifiedCommercial if AAA is unavailable. Arbitration will occur on an individual basis only. Class actions, class arbitrations, representative actions, private attorney general actions, and jury trials are waived to the maximum extent permitted by law.",
      ],
    },
    {
      heading: "19. Termination",
      paragraphs: [
        "QualifiedCommercial may suspend or terminate access, remove content, disable features, or refuse service if a user violates these Terms, creates risk, fails to pay authorized fees, misuses communications, uploads unauthorized information, threatens platform integrity, or if continued service is not commercially, legally, or operationally appropriate. Termination does not eliminate payment obligations, record retention, audit rights, disclaimers, limitations, arbitration provisions, indemnity, or obligations that by nature should survive.",
      ],
    },
    {
      heading: "20. Contact",
      paragraphs: [
        "Questions about these Terms may be sent to Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// TODO(compliance-review-es): Spanish translation of the Terms and
// Conditions — AI-assisted translation, NOT YET reviewed by a native-
// Spanish-speaking compliance reviewer. Do not treat as legally equivalent
// to the English version until reviewed and this TODO is removed.
export const TERMS_AND_CONDITIONS_ES: LegalDocument = {
  title: "Términos y condiciones",
  effectiveDate: "25 de diciembre de 2026",
  preamble:
    "Qualified Commercial LLC, formada en Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.2.1. Estos Términos contienen limitaciones de responsabilidad, requisitos de responsabilidad del usuario, consentimiento para comunicaciones electrónicas, limitaciones de IA, términos de autorización de pago, límites de disponibilidad del servicio, arbitraje y renuncia a acciones colectivas. Léalos cuidadosamente antes de usar la plataforma.",
  sections: [
    {
      heading: "1. Aceptación de los Términos",
      paragraphs: [
        "Estos Términos y condiciones constituyen un acuerdo vinculante entre el usuario y Qualified Commercial LLC. El usuario acepta estos Términos al crear una cuenta, acceder a la plataforma, usar la aplicación móvil, invitar a un cliente, subir un documento, delegar tareas a la IA, firmar electrónicamente, autorizar comunicaciones, presentar un expediente de financiamiento o usar QualifiedCommercial de cualquier otra manera.",
        "Si el usuario actúa en nombre de una empresa, prestatario, cliente, garante, profesional inmobiliario, corredor, agente u otra organización, declara que tiene facultades para obligar a esa persona u organización y para proporcionar información, consentimientos, documentos e instrucciones a través de la plataforma.",
      ],
    },
    {
      heading: "2. Descripción de los servicios",
      paragraphs: [
        "QualifiedCommercial ofrece una plataforma tecnológica para los procesos de financiamiento comercial e inmobiliario. La plataforma puede incluir el registro inicial de clientes, recopilación de documentos, revisión de expedientes asistida por IA, auditoría interna de expedientes, gestión de tareas, herramientas para que profesionales inmobiliarios, corredores y agentes gestionen sus expedientes en curso, notificaciones móviles, procesos de firma electrónica y de autorización de pagos, herramientas de comunicación, preparación de documentación para prestamistas y envío de paquetes de documentos validados a entidades de crédito externas o socios de financiamiento seleccionados.",
        "Salvo que se indique lo contrario en un acuerdo escrito por separado, Qualified Commercial LLC no actúa como prestamista, administrador de préstamos, buró de crédito, agencia de informes del consumidor, tasador, compañía de títulos de propiedad, agente de cierre, proveedor de seguros, asesor fiscal, abogado, contador público certificado (CPA) ni proveedor de atención al cliente para la administración del préstamo después del cierre.",
      ],
    },
    {
      heading: "3. Requisitos de participación y responsabilidad por la cuenta",
      paragraphs: [
        "Los usuarios deben proporcionar información exacta, actualizada y completa.",
        "Los usuarios deben mantener la confidencialidad de las credenciales de inicio de sesión, los dispositivos, las cuentas de correo electrónico y los números de teléfono utilizados para la verificación.",
        "Los usuarios deben actualizar sin demora los datos de la cuenta y del expediente de financiamiento si cambian.",
        "Los usuarios no pueden suplantar a otra persona, subir información sin autorización, hacer uso indebido de la plataforma, interferir con la seguridad ni intentar acceder a expedientes sin permiso.",
        "Los usuarios son responsables de la actividad realizada desde sus cuentas, incluida la de empleados, asistentes, miembros del equipo, contratistas o representantes autorizados.",
      ],
    },
    {
      heading: "4. Expedientes de financiamiento, documentación para prestamistas y ausencia de garantía de aprobación",
      paragraphs: [
        "Las proyecciones de financiamiento, las condiciones estimadas del préstamo, las observaciones generadas por IA, los escenarios internos de evaluación crediticia, las estimaciones de pagos, los supuestos sobre tasas, las estimaciones de apalancamiento, las estimaciones del HUD, los cálculos de DSCR/LTV/LTC y otros resultados similares son preliminares e informativos. No constituyen aprobaciones definitivas, compromisos de préstamo, acuerdos de fijación de tasas, hojas de términos vinculantes, tasaciones, valoraciones, opiniones jurídicas, asesoramiento fiscal ni garantías de cierre.",
        "El prestamista, la entidad de crédito, el socio de financiamiento, el administrador del préstamo, el inversionista o el proveedor externo correspondiente controla la aprobación final, los precios, las condiciones, las decisiones crediticias, los requisitos de documentación, el tratamiento de las valoraciones, la fijación de tasas, las excepciones, el desembolso y la administración del préstamo. Las proyecciones del préstamo y las condiciones internas pueden no concretarse al cierre según lo previsto debido a cambios del mercado o del crédito, problemas con las garantías, cambios de tasas, requisitos adicionales del prestamista, condiciones del inmueble, demoras de terceros, en la documentación o del prestatario, retrasos por intervención humana al fijar las tasas u otros factores.",
      ],
    },
    {
      heading: "5. Asistencia de la IA y supervisión del usuario",
      paragraphs: [
        "QualifiedCommercial puede usar sistemas asistidos por IA para analizar información, detectar documentos faltantes, ayudar a preparar paquetes de documentos, redactar comunicaciones, facilitar la evaluación crediticia, resumir expedientes, gestionar procesos y prestar asistencia a profesionales inmobiliarios, corredores y agentes. La IA puede cometer errores y producir resultados incompletos, inexactos, desactualizados, contradictorios o inadecuados. Los usuarios deben revisar los resultados de la IA antes de basarse en ellos, enviarlos, presentarlos o usarlos en un expediente de financiamiento.",
        "La IA no sustituye la revisión humana, la evaluación crediticia del prestamista, la revisión legal o fiscal, el criterio profesional ni la responsabilidad del usuario. Los usuarios siguen siendo responsables de verificar la información, supervisar las tareas delegadas, corregir errores, confirmar los consentimientos y determinar si el expediente está listo para presentarlo al prestamista.",
      ],
    },
    {
      heading: "6. Obligaciones de los profesionales inmobiliarios, corredores, agentes y usuarios profesionales",
      paragraphs: [
        "Los profesionales inmobiliarios, corredores, agentes y demás usuarios profesionales son responsables de mantener las relaciones con sus clientes, obtener autorización para subir los datos de sus clientes, obtener los consentimientos necesarios, supervisar la gestión de expedientes mediante IA, revisar las tareas delegadas, verificar las comunicaciones y asegurarse de que su uso de la plataforma cumpla las obligaciones que les correspondan en materia inmobiliaria, crediticia, publicitaria, de privacidad, de ejercicio profesional y de protección del consumidor.",
        "QualifiedCommercial no venderá los datos de posibles clientes ni los contactos de clientes que suban los profesionales inmobiliarios, ni tratará de hacer negocios con esos clientes fuera de la relación facilitada por el profesional inmobiliario, corredor o agente, salvo que el cliente contacte a QualifiedCommercial por iniciativa propia, se otorgue una autorización por separado, la relación ya no sea aplicable o la ley exija actuar. QualifiedCommercial puede comunicarse con esos clientes cuando sea necesario para operar la plataforma, completar tareas delegadas por el usuario profesional, obtener documentos o firmas, tramitar expedientes de financiamiento y presentar a los prestamistas los paquetes de documentos autorizados.",
      ],
    },
    {
      heading: "7. Programa de SMS de Atención al Cliente de Qualified Commercial",
      paragraphs: [
        "El Programa de SMS de Atención al Cliente de Qualified Commercial envía comunicaciones transaccionales sobre la cuenta y el expediente de financiamiento, como confirmaciones y recordatorios de citas, enlaces seguros de acceso y verificación, solicitudes de conexión bancaria, de documentos y de firmas electrónicas, avisos de elementos faltantes, actualizaciones del estado del expediente y de la documentación para prestamistas, alertas de seguridad y respuestas a solicitudes de asistencia. Los mensajes promocionales, incluidos los anuncios de programas, las actualizaciones de tasas y las ofertas, pertenecen a un programa de mercadotecnia independiente que requiere un consentimiento por separado.",
        "Proporcionar un número móvil, crear una cuenta, aceptar una invitación, iniciar un expediente de financiamiento o usar la plataforma no inscribe a nadie en ninguno de los dos programas de mensajes de texto. Solo inscribimos un número móvil cuando su titular otorga su consentimiento afirmativo y por separado mediante un control sin marcar del programa correspondiente. Seleccionar el control de Atención al Cliente no selecciona el control de mercadotecnia. El consentimiento SMS es opcional y no es condición para comprar, solicitar o recibir financiamiento ni usar parte alguna de la plataforma. Las comunicaciones necesarias del expediente pueden continuar por correo electrónico.",
        "Cuando un representante de QualifiedCommercial obtiene el consentimiento en una visita presencial, la persona que atiende el número móvil debe ser quien marque las casillas o manifieste su conformidad al representante. Registramos el texto exacto que se mostró, el representante que obtuvo el consentimiento, la fecha y hora y la dirección de red del dispositivo utilizado. Un representante no puede inscribir un número en nombre de otra persona sin el consentimiento expreso de esa persona.",
        "La frecuencia de los mensajes varía según la actividad de la cuenta y del expediente de financiamiento. Pueden aplicarse tarifas de mensajes y datos. Para darse de baja, responda STOP y recibirá un único mensaje de confirmación. Para obtener ayuda, responda HELP o escriba a support@qualifiedcommercial.com. Los operadores de telefonía no son responsables de los mensajes que se retrasen o no se entreguen. Twilio, AWS End User Messaging u otro proveedor de mensajería que actúe exclusivamente en nuestro nombre entregan los mensajes de texto.",
        "No se vende, alquila ni comparte información de teléfonos móviles, números de teléfono, datos de inscripción voluntaria en SMS ni consentimientos para recibir SMS con terceros o afiliados para sus propios fines de mercadotecnia o promoción. Solo divulgamos información de teléfonos móviles a los proveedores de servicios que entregan mensajes y dan soporte a nuestro programa de mensajería, exclusivamente con ese fin operativo. El consentimiento para recibir nuestros mensajes de texto nunca se transfiere a otra parte.",
        "Darse de baja de los mensajes de texto no cancela los correos electrónicos. Mientras el expediente esté activo, seguirá recibiendo correos sobre su cuenta y su expediente porque contienen solicitudes sin las cuales el trámite no puede avanzar. Cada correo de mercadotecnia incluye un enlace para darse de baja. Las notificaciones automáticas se controlan desde la configuración del dispositivo o de la aplicación.",
      ],
    },
    {
      heading: "8. Registros electrónicos y firmas electrónicas",
      paragraphs: [
        "Los usuarios aceptan realizar transacciones electrónicamente, recibir registros electrónicos, firmar documentos electrónicamente y recibir copias a través de la plataforma o por correo electrónico. Las firmas electrónicas, las confirmaciones mediante casillas de verificación, los nombres escritos con el teclado, las firmas trazadas a mano, las acciones de firma con un clic, las confirmaciones mediante claves de un solo uso (OTP) y acciones similares pueden considerarse firmas, consentimientos, autorizaciones y registros.",
        "La plataforma puede registrar el nombre, correo electrónico, teléfono e identificador del firmante, la dirección IP, el dispositivo o navegador, la fecha y hora, el texto del consentimiento, la versión del documento, el método de firma, el historial de auditoría y la huella digital (hash) del documento final. Los usuarios pueden solicitar copias en papel o retirar el consentimiento electrónico contactando a QualifiedCommercial. Retirarlo puede retrasar o impedir que sigan usando la plataforma, completen la firma, autoricen una consulta de crédito o un pago o presenten la documentación al prestamista.",
      ],
    },
    {
      heading: "9. Consultas de crédito, revisión de expedientes e intercambio de información con prestamistas",
      paragraphs: [
        "La revisión interna del expediente puede incluir la revisión de la información proporcionada por el usuario, profesional inmobiliario, corredor, agente, prestatario, garante o representante autorizado. Esta revisión no es necesariamente una consulta de crédito que pueda afectar el puntaje crediticio. Para realizar una consulta de ese tipo se requiere una autorización por separado. Al autorizarla, el usuario permite que QualifiedCommercial, su proveedor de servicios de crédito o de informes y las partes seleccionadas que intervienen en el préstamo obtengan informes del consumidor, informes crediticios e información crediticia relacionada para la revisión del financiamiento, la evaluación crediticia, la tramitación, la colocación y la administración del préstamo u otros fines relacionados permitidos. Una consulta de este tipo puede aparecer en el informe de crédito y afectar el puntaje crediticio.",
        "Cuando un expediente de financiamiento se ha validado y está listo para la evaluación crediticia propiamente dicha, QualifiedCommercial puede enviar el paquete de financiamiento, los documentos y la información relacionada a prestamistas externos, entidades de crédito, socios de financiamiento, procesadores, analistas de crédito, proveedores de servicios de crédito o de informes y otros proveedores de servicios seleccionados, según se autorice o resulte necesario para el proceso de financiamiento.",
      ],
    },
    {
      heading: "10. Autorización de pago y de uso de tarjeta de crédito",
      paragraphs: [
        "Si un usuario proporciona información de pago o firma una autorización de uso de tarjeta de crédito, autoriza a QualifiedCommercial o a su procesador de pagos a efectuar cargos al método de pago autorizado por los montos, para los fines, en los plazos y conforme a las condiciones indicadas en la autorización o pantalla de la plataforma correspondiente. Siempre que sea posible, los datos de tarjetas de pago deben procesarse mediante métodos de pago que utilicen tokens o estén alojados por un proveedor. QualifiedCommercial no almacena intencionalmente códigos CVV/CVC y no debe almacenar números completos de tarjeta sin procesar en las bases de datos de la plataforma ni en archivos PDF firmados.",
        "Los usuarios son responsables de comprobar que la información de pago sea exacta y de contar con autorización para usar el método de pago. Las comisiones, los reembolsos, las reversiones, los contracargos y las cancelaciones se rigen por la autorización de pago correspondiente, los términos de la plataforma y cualquier acuerdo escrito por separado.",
      ],
    },
    {
      heading: "11. Privacidad, protección de datos y publicidad",
      paragraphs: [
        "El uso de la plataforma está sujeto a la Política de privacidad y al Aviso de privacidad financiera. QualifiedCommercial no vende a cambio de dinero información de prestatarios ni datos de posibles clientes que suban los profesionales inmobiliarios. QualifiedCommercial puede usar proveedores de servicios como AWS, Twilio, AWS End User Messaging, proveedores de correo electrónico, procesadores de pagos, herramientas de firma electrónica y gestión documental, Meta/Facebook, Google Ads, proveedores de análisis y otros proveedores similares para operar, proteger, promocionar, medir y mejorar la plataforma, gestionar comunicaciones y dirigir publicidad a visitantes anteriores.",
        "Los anuncios dirigidos a visitantes anteriores pueden aparecer entre las publicaciones de las redes sociales del usuario, en los resultados de búsqueda, en espacios de publicidad gráfica o en otros canales digitales. Algunas leyes de privacidad pueden considerar ciertas actividades de reorientación publicitaria o de análisis como intercambio de información o publicidad dirigida, aunque no se venda información a cambio de dinero. Los usuarios pueden consultar las opciones de exclusión en la Política de privacidad.",
      ],
    },
    {
      heading: "12. Disponibilidad del servicio y sistemas de terceros",
      paragraphs: [
        "La plataforma puede depender de AWS, proveedores de internet, operadores de telefonía móvil, proveedores de SMS y correo electrónico, procesadores de pagos, tiendas de aplicaciones, proveedores de IA, proveedores de servicios de crédito o de informes, prestamistas y otros terceros. QualifiedCommercial no garantiza que la plataforma esté disponible sin interrupciones, sin errores, de manera segura ni en tiempo real. La plataforma puede quedar fuera de servicio o experimentar demoras, interrupciones, fallas en los mensajes, problemas de sincronización de datos, disminución del rendimiento o pérdida de acceso por mantenimiento, interrupciones de un proveedor o de AWS, incidentes de ciberseguridad, problemas del operador de telefonía, fallas de internet, defectos del software o circunstancias fuera del control de QualifiedCommercial.",
      ],
    },
    {
      heading: "13. Usos prohibidos",
      paragraphs: [
        "Presentar información falsa, engañosa, no autorizada, incompleta o fraudulenta.",
        "Subir información de clientes, prestatarios, garantes o posibles clientes sin las facultades o el consentimiento correspondientes.",
        "Usar la plataforma para tomar decisiones ilícitas en materia de crédito, préstamos, vivienda o publicidad, o decisiones discriminatorias ilícitas.",
        "Eludir medidas de seguridad, extraer datos de forma automatizada, realizar ingeniería inversa, interrumpir las operaciones o intentar acceder sin autorización.",
        "Usar resultados de la IA sin una revisión humana adecuada cuando afecten a un cliente, prestatario, expediente de financiamiento, paquete de documentos para un prestamista, pago u obligación legal o de cumplimiento normativo.",
        "Enviar mensajes no solicitados, mensajes de texto ilícitos, comunicaciones engañosas o mensajes sin el consentimiento exigido, o realizar llamadas ilícitas.",
      ],
    },
    {
      heading: "14. Propiedad intelectual",
      paragraphs: [
        "QualifiedCommercial, su software, el diseño de sus procesos, las funciones de gestión de expedientes mediante IA, las plantillas, las interfaces, los textos, los gráficos, los elementos de identidad de marca, los logotipos y los materiales de la plataforma son propiedad de Qualified Commercial LLC o de sus licenciantes. Los usuarios reciben un derecho limitado, revocable, no exclusivo e intransferible para usar la plataforma únicamente con fines autorizados.",
      ],
    },
    {
      heading: "15. Exclusión de garantías",
      paragraphs: [
        "La plataforma se proporciona «tal cual» y «según disponibilidad». En la máxima medida permitida por la ley, QualifiedCommercial excluye las garantías de comerciabilidad, idoneidad para un fin determinado, titularidad, ausencia de infracción de derechos, acceso ininterrumpido, funcionamiento sin errores, exactitud de los resultados de la IA, aprobación del financiamiento, disponibilidad de tasas, aceptación del prestamista, cierre, rentabilidad, exactitud de las valoraciones o asistencia para la administración del préstamo después del cierre.",
      ],
    },
    {
      heading: "16. Limitación de responsabilidad",
      paragraphs: [
        "En la máxima medida permitida por la ley, QualifiedCommercial no será responsable de daños indirectos, incidentales, especiales, consecuentes, ejemplares o punitivos, ni de daños por pérdida de ganancias, ingresos, oportunidades, prestigio comercial o datos, interrupción del negocio, denegación de financiamiento, demora del préstamo, cambio de tasa, problemas de administración del préstamo, decisiones de prestamistas externos, errores de la IA, demoras en los mensajes o interrupciones del servicio. La responsabilidad total de QualifiedCommercial por cualquier reclamación no excederá el monto que el usuario haya pagado a QualifiedCommercial por el servicio que originó la reclamación durante los tres meses anteriores al hecho, o cien dólares si no pagó monto alguno, salvo que la ley exija un límite diferente.",
      ],
    },
    {
      heading: "17. Indemnización",
      paragraphs: [
        "Los usuarios aceptan defender, indemnizar y mantener indemnes a QualifiedCommercial, sus propietarios, directivos, empleados, contratistas, proveedores de servicios y afiliados frente a reclamaciones, pérdidas, responsabilidades, daños, costos y gastos derivados del contenido del usuario, la carga de información sin autorización, información inexacta, uso indebido de la plataforma, incumplimiento de estos Términos, infracción de la ley, controversias con clientes, falta de consentimiento, obligaciones profesionales, controversias sobre pagos o uso de resultados de IA sin la debida revisión.",
      ],
    },
    {
      heading: "18. Ley aplicable, arbitraje y renuncia a acciones colectivas",
      paragraphs: [
        "Estos Términos se rigen por las leyes de Nueva Jersey, sin tener en cuenta las normas sobre conflictos de leyes. Antes de presentar una reclamación, las partes acuerdan intentar resolverla de manera informal mediante una notificación escrita a support@qualifiedcommercial.com o a la dirección postal indicada anteriormente.",
        "Salvo en asuntos de menor cuantía, propiedad intelectual, medidas cautelares o reclamaciones que legalmente no puedan someterse a arbitraje, las controversias se resolverán mediante arbitraje individual vinculante administrado por la American Arbitration Association (AAA) o por un proveedor de arbitraje comparable que QualifiedCommercial elija si la AAA no está disponible. El arbitraje se llevará a cabo únicamente de forma individual. En la máxima medida permitida por la ley, se renuncia a las acciones colectivas, arbitrajes colectivos, acciones de representación, acciones ejercidas por particulares en defensa del interés público y juicios con jurado.",
      ],
    },
    {
      heading: "19. Terminación",
      paragraphs: [
        "QualifiedCommercial puede suspender o cancelar el acceso, eliminar contenido, deshabilitar funciones o denegar el servicio si un usuario infringe estos Términos, genera riesgos, no paga los cargos autorizados, hace uso indebido de las comunicaciones, sube información sin autorización o amenaza la integridad de la plataforma, o si continuar prestando el servicio no resulta adecuado desde el punto de vista comercial, legal u operativo. La terminación no extingue las obligaciones de pago o conservación de registros, los derechos de auditoría, las exclusiones de garantías, las limitaciones, las disposiciones de arbitraje, la obligación de indemnizar ni las obligaciones que por su naturaleza deban subsistir.",
      ],
    },
    {
      heading: "20. Contacto",
      paragraphs: [
        "Puede enviar preguntas sobre estos Términos a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, o por correo electrónico a support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Funding, AI, Communications, and Platform Disclosure — v1.2.1 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const FUNDING_AI_DISCLOSURE: LegalDocument = {
  title: "Funding, AI, Communications, and Platform Disclosure",
  effectiveDate: "December 25, 2026",
  preamble:
    "Qualified Commercial LLC, formed in New Jersey. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.2.1. This disclosure explains important limitations and consents related to funding projections, AI underwriting support, internal file audits, lender package submission, communications, e-signatures, payment authorization, advertising, data security, downtime and post-closing servicing.",
  sections: [
    {
      heading: "1. QualifiedCommercial Is a Technology and Funding Workflow Platform",
      paragraphs: [
        "QualifiedCommercial helps users collect information, organize documents, prepare funding files, obtain authorizations, manage communications, and submit validated packages to selected third-party lending companies or funding partners. Unless a separate written agreement says otherwise, Qualified Commercial LLC does not itself provide the final loan, service the loan after closing, guarantee approval, guarantee closing, guarantee rate locks, or act as post-closing customer support for the lender or servicer.",
      ],
    },
    {
      heading: "2. AI Underwriter and AI Pipeline Disclosure",
      paragraphs: [
        "QualifiedCommercial uses AI-assisted underwriting and workflow tools. The AI may review uploaded documents, identify missing items, summarize files, generate internal observations, estimate scenarios, assist with communications, and help realtors/brokers/agents manage delegated pipeline tasks. AI can make mistakes. AI may produce inaccurate, incomplete, delayed, inconsistent, outdated, or unsupported results.",
        "AI-generated outputs are not final underwriting decisions, final lender decisions, legal advice, tax advice, appraisals, valuations, credit approvals, commitments to lend, rate locks, or guarantees. Human users, professional users, and lenders must review and validate information before using it for real underwriting, communications, payment authorization, signature requests, lender submission, or business decisions.",
      ],
    },
    {
      heading: "3. Internal File Audit and Hard Credit Pull Distinction",
      paragraphs: [
        "QualifiedCommercial may conduct an internal file audit using information supplied by the user, realtor, broker, agent, borrower, guarantor, or authorized representative. This internal audit may evaluate document completeness, funding fit, property information, financial information, user-supplied credit-related information, and potential lender-package readiness. An internal audit alone does not necessarily create a hard credit inquiry.",
        "A hard credit pull requires a separate authorization. If a user authorizes a hard pull, the user authorizes QualifiedCommercial, its credit/reporting provider, selected lending partners, funding partners, processors, underwriters, and related service providers to obtain consumer reports, credit reports, and related credit information for a permissible funding, underwriting, processing, placement, servicing, or related purpose. A hard credit inquiry may appear on the user's credit report and may affect the user's credit score.",
      ],
    },
    {
      heading: "4. Lender Package Submission and Third-Party Underwriting",
      paragraphs: [
        "When a file is validated and ready for real underwriting, QualifiedCommercial may push or transmit the lending package, documents, data, and related information to selected third-party lending companies, funding partners, processors, underwriters, credit/reporting vendors, and service providers. No unrelated party receives the information for independent marketing or lead sale purposes. Information is shared for the funding workflow, underwriting, processing, servicing, compliance, security, or legally required purposes described in the Privacy Policy.",
        "The lending company, funding partner, investor, underwriter, or servicer may impose additional requirements, request additional documents, adjust terms, decline the file, modify conditions, or make final decisions independently. QualifiedCommercial does not control every lender requirement or post-submission result.",
      ],
    },
    {
      heading: "5. Loan Projections, Terms, and Market Risk",
      paragraphs: [
        "Not all loan projections, scenarios, estimated HUDs, payment amounts, internal underwriting terms, AI findings, prequalification indicators, or expected lender terms close as projected. Results may change because of market changes, rate changes, lender overlays, credit information, property valuation, appraisal results, title issues, insurance issues, borrower delay, document delay, human delay to lock rates, third-party processing time, lender conditions, servicing requirements, or other factors.",
        "Users should not rely on preliminary projections as a guarantee of profitability, affordability, approval, rate, funding amount, closing date, or final lender acceptance.",
      ],
    },
    {
      heading: "6. Realtor, Broker, and Agent Responsibility",
      paragraphs: [
        "Realtors, brokers, agents, and professional users are responsible for supervising the AI pipeline, reviewing delegated tasks, maintaining proper authority from their clients, obtaining client consents, verifying documents, checking communications before sending, and ensuring that their use of QualifiedCommercial complies with professional, advertising, real estate, lending, privacy, and consumer protection obligations.",
        "QualifiedCommercial will not sell realtor-uploaded leads or client contacts and will not attempt to make business with those clients outside the relationship provided by the realtor, broker, or agent, except where the client independently contacts QualifiedCommercial, a separate authorization is provided, the relationship is no longer applicable, or law requires action. QualifiedCommercial may communicate with those clients as needed to complete authorized file tasks, signatures, document requests, AI workflow messages, and lender package processing.",
      ],
    },
    {
      heading: "7. Communications Consent and Customer Care SMS",
      paragraphs: [
        "Creating an account, accepting an invitation, providing a phone number, starting or participating in a file, or using the platform authorizes account-related communications by email, in-app message, and similar non-SMS channels as permitted by law. None of those actions, by itself, enrolls a user in SMS/text messages.",
        "The Qualified Commercial Customer Care SMS Program sends appointment confirmations and reminders, secure access and verification links, bank-connection requests, document and signature requests, missing-item notices, file and lender-package status updates, account security alerts, and support replies. We send these texts only after the owner of the number gives separate, affirmative consent through an unchecked Customer Care SMS control. Promotional texts require a different unchecked marketing consent control.",
        "SMS consent is optional and is not a condition of purchase, applying for funding, receiving funding, or using the platform. Message frequency varies according to account and funding-file activity. Message and data rates may apply. Reply STOP to unsubscribe and HELP for help, or email support@qualifiedcommercial.com. Text messages may be delivered by Twilio, AWS End User Messaging, or another provider acting only on our behalf. Opting out does not close a file; required communications continue by email.",
        "No mobile information, phone number, SMS opt-in data, or SMS consent is sold, rented, or shared with third parties or affiliates for their own marketing or promotional purposes. Mobile information is disclosed only to service providers that deliver and support the messaging program, and only for that operational purpose.",
      ],
    },
    {
      heading: "8. Mobile Application and Push Notifications",
      paragraphs: [
        "The mobile application may send push notifications about account activity, file updates, AI tasks, missing documents, signature requests, lender submission status, security alerts, and service notices. Push notifications can be managed through device or app settings. Disabling push notifications may affect the user's ability to receive timely updates.",
      ],
    },
    {
      heading: "9. E-Signatures and Electronic Records",
      paragraphs: [
        "QualifiedCommercial may present authorizations, disclosures, consents, payment forms, credit pull authorizations, lender package authorizations, and other records electronically. By signing electronically or clicking to accept, the user agrees that electronic signatures, checkboxes, typed names, drawn signatures, click-to-sign actions, OTP confirmations, and similar actions may be legally binding and may be used to document consent.",
        "The platform may capture signer identity, email, phone, IP address, device/browser, timestamp, document version, consent text, audit trail, and final PDF or certificate. Users can request a paper copy or withdraw electronic consent by contacting QualifiedCommercial, but withdrawal may delay or prevent the completion of the file.",
      ],
    },
    {
      heading: "10. Payment and Credit Card Authorization",
      paragraphs: [
        "If a user authorizes a credit card or payment method, the user authorizes the charge or payment according to the amount, purpose, timing, and terms shown in the authorization screen or signed authorization. QualifiedCommercial should use tokenized or hosted payment processing where possible. QualifiedCommercial does not intentionally store CVV/CVC codes and should not store full raw card numbers in its database or signed PDFs. Payment records may show card brand, last four digits, expiration month/year, token/reference ID, authorized amount, purpose, timestamp, and audit record.",
      ],
    },
    {
      heading: "11. Privacy, Advertising, and Retargeting",
      paragraphs: [
        "QualifiedCommercial does not sell borrower information, realtor-uploaded leads, or client contact information for money. QualifiedCommercial may use Meta/Facebook, Google Ads, cookies, pixels, SDKs, and similar tools for analytics, retargeting, conversion measurement, and advertising. Retargeting ads may appear in the user's feed or other digital placements. Some laws may classify certain retargeting or analytics activity as targeted advertising or sharing, even when information is not sold for money. Users can review choices in the Privacy Policy.",
      ],
    },
    {
      heading: "12. Security, Encryption, and Downtime",
      paragraphs: [
        "QualifiedCommercial uses encryption and security controls designed to protect data. However, no system is perfectly secure. The platform may be unavailable, delayed, degraded, or interrupted due to AWS outages, third-party vendor outages, mobile carrier issues, internet failures, maintenance, security events, software defects, or other causes. QualifiedCommercial is not responsible for lender decisions, post-closing servicing support, or third-party outages outside its control.",
      ],
    },
    {
      heading: "13. No Post-Loan Servicing Support",
      paragraphs: [
        "After a loan closes or is transferred to a lending company, servicer, funding partner, or third party, post-closing servicing, payment processing, escrow questions, payoff statements, servicing disputes, modification requests, and lender customer support are handled by the lender, servicer, or applicable third party. QualifiedCommercial does not represent that it is the lender's customer support or servicing department unless a separate written servicing agreement expressly says so.",
      ],
    },
    {
      heading: "14. Contact",
      paragraphs: [
        "Questions about this disclosure may be sent to Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// TODO(compliance-review-es): Spanish translation of the Funding, AI,
// Communications, and Platform Disclosure — AI-assisted translation, NOT
// YET reviewed by a native-Spanish-speaking compliance reviewer. Do not
// treat as legally equivalent to the English version until reviewed and
// this TODO is removed.
export const FUNDING_AI_DISCLOSURE_ES: LegalDocument = {
  title: "Divulgación sobre financiamiento, IA, comunicaciones y la plataforma",
  effectiveDate: "25 de diciembre de 2026",
  preamble:
    "Qualified Commercial LLC, formada en Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.2.1. Esta divulgación explica limitaciones y consentimientos importantes relacionados con proyecciones de financiamiento, asistencia de la IA en la evaluación crediticia, auditorías internas de expedientes, envío de documentación a prestamistas, comunicaciones, firmas electrónicas, autorización de pago, publicidad, seguridad de datos, interrupciones y administración del préstamo después del cierre.",
  sections: [
    {
      heading: "1. QualifiedCommercial es una plataforma tecnológica para procesos de financiamiento",
      paragraphs: [
        "QualifiedCommercial ayuda a los usuarios a recopilar información, organizar documentos, preparar expedientes de financiamiento, obtener autorizaciones, gestionar comunicaciones y presentar paquetes de documentos validados a entidades de crédito externas o socios de financiamiento seleccionados. Salvo que se indique lo contrario en un acuerdo escrito por separado, Qualified Commercial LLC no otorga por sí misma el préstamo definitivo, no lo administra después del cierre, no garantiza la aprobación, el cierre ni la fijación de tasas y no presta servicios de atención al cliente después del cierre en nombre del prestamista o del administrador del préstamo.",
      ],
    },
    {
      heading: "2. Divulgación sobre la evaluación crediticia y la gestión de expedientes mediante IA",
      paragraphs: [
        "QualifiedCommercial utiliza herramientas de evaluación crediticia y gestión de procesos asistidas por IA. La IA puede revisar documentos cargados, detectar elementos faltantes, resumir expedientes, generar observaciones internas, estimar escenarios, ayudar con las comunicaciones y apoyar a profesionales inmobiliarios, corredores y agentes en la gestión de tareas delegadas de sus expedientes en curso. La IA puede cometer errores. Sus resultados pueden ser inexactos, incompletos, tardíos, contradictorios, desactualizados o carecer de fundamento.",
        "Los resultados generados por IA no constituyen decisiones definitivas de evaluación crediticia ni decisiones finales del prestamista, asesoramiento legal o fiscal, tasaciones, valoraciones, aprobaciones de crédito, compromisos de otorgar préstamos, acuerdos de fijación de tasas ni garantías. Los usuarios humanos, los usuarios profesionales y los prestamistas deben revisar y validar la información antes de usarla para la evaluación crediticia propiamente dicha, comunicaciones, autorizaciones de pago, solicitudes de firma, presentaciones a prestamistas o decisiones comerciales.",
      ],
    },
    {
      heading: "3. Diferencia entre la auditoría interna del expediente y una consulta de crédito que puede afectar el puntaje crediticio",
      paragraphs: [
        "QualifiedCommercial puede realizar una auditoría interna del expediente con la información que proporcione el usuario, profesional inmobiliario, corredor, agente, prestatario, garante o representante autorizado. Esta auditoría puede evaluar si la documentación está completa, si el financiamiento es adecuado, la información inmobiliaria y financiera, los datos crediticios proporcionados por el usuario y si la documentación podría estar lista para presentarse al prestamista. Una auditoría interna por sí sola no genera necesariamente una consulta de crédito que pueda afectar el puntaje crediticio.",
        "Una consulta de crédito que pueda afectar el puntaje crediticio requiere una autorización por separado. Al autorizarla, el usuario permite que QualifiedCommercial, su proveedor de servicios de crédito o de informes, socios crediticios y de financiamiento seleccionados, procesadores, analistas de crédito y proveedores de servicios relacionados obtengan informes del consumidor, informes crediticios e información crediticia relacionada para fines permitidos de financiamiento, evaluación crediticia, tramitación, colocación o administración del préstamo u otros fines relacionados permitidos. Una consulta de este tipo puede aparecer en el informe de crédito del usuario y afectar su puntaje crediticio.",
      ],
    },
    {
      heading: "4. Presentación de documentación al prestamista y evaluación crediticia por terceros",
      paragraphs: [
        "Cuando un expediente se ha validado y está listo para la evaluación crediticia propiamente dicha, QualifiedCommercial puede enviar o transmitir el paquete de financiamiento, los documentos, los datos y la información relacionada a entidades de crédito externas, socios de financiamiento, procesadores, analistas de crédito, proveedores de servicios de crédito o de informes y otros proveedores de servicios seleccionados. Ninguna parte ajena al proceso recibe la información para hacer mercadotecnia por cuenta propia ni vender datos de posibles clientes. La información se comparte para los fines descritos en la Política de privacidad relacionados con el proceso de financiamiento, la evaluación crediticia, la tramitación, la administración del préstamo, el cumplimiento normativo, la seguridad o las exigencias legales.",
        "La entidad de crédito, el socio de financiamiento, el inversionista, el analista de crédito o el administrador del préstamo puede imponer requisitos adicionales, solicitar más documentos, ajustar los términos, rechazar el expediente, modificar las condiciones o tomar decisiones finales por su cuenta. QualifiedCommercial no controla todos los requisitos del prestamista ni todos los resultados posteriores a la presentación.",
      ],
    },
    {
      heading: "5. Proyecciones del préstamo, condiciones y riesgo de mercado",
      paragraphs: [
        "No todas las proyecciones de préstamos, escenarios, estimaciones de los formularios HUD, montos de pago, condiciones internas de evaluación crediticia, conclusiones de la IA, indicadores de precalificación o condiciones esperadas del prestamista se concretan al cierre según lo proyectado. Los resultados pueden cambiar debido a cambios del mercado o de las tasas, requisitos adicionales de los prestamistas, información crediticia, valoración del inmueble, resultados de la tasación, problemas con el título de propiedad o el seguro, demoras del prestatario o en la documentación, retrasos por intervención humana al fijar las tasas, tiempos de tramitación de terceros, condiciones del prestamista, requisitos de administración del préstamo u otros factores.",
        "Los usuarios no deben considerar las proyecciones preliminares como garantía de rentabilidad, capacidad de pago, aprobación, tasa, monto de financiamiento, fecha de cierre o aceptación final del prestamista.",
      ],
    },
    {
      heading: "6. Responsabilidad de los profesionales inmobiliarios, corredores y agentes",
      paragraphs: [
        "Los profesionales inmobiliarios, corredores, agentes y usuarios profesionales son responsables de supervisar la gestión de expedientes mediante IA, revisar las tareas delegadas, mantener las autorizaciones pertinentes de sus clientes, obtener su consentimiento, verificar documentos, comprobar las comunicaciones antes de enviarlas y asegurarse de que su uso de QualifiedCommercial cumpla las obligaciones profesionales, publicitarias, inmobiliarias, crediticias, de privacidad y de protección del consumidor.",
        "QualifiedCommercial no venderá los datos de posibles clientes ni los contactos de clientes que suban los profesionales inmobiliarios, ni tratará de hacer negocios con esos clientes fuera de la relación facilitada por el profesional inmobiliario, corredor o agente, salvo que el cliente contacte a QualifiedCommercial por iniciativa propia, se otorgue una autorización por separado, la relación ya no sea aplicable o la ley exija actuar. QualifiedCommercial puede comunicarse con esos clientes cuando sea necesario para completar las tareas autorizadas del expediente, obtener firmas, solicitar documentos, enviar mensajes de los procesos asistidos por IA y tramitar la documentación para el prestamista.",
      ],
    },
    {
      heading: "7. Consentimiento para las comunicaciones y SMS de Atención al Cliente",
      paragraphs: [
        "Crear una cuenta, aceptar una invitación, proporcionar un número de teléfono, iniciar un expediente o participar en él, o usar la plataforma autoriza las comunicaciones sobre la cuenta por correo electrónico, mensajes dentro de la aplicación y canales similares distintos de los SMS, en la medida permitida por la ley. Ninguna de esas acciones, por sí sola, inscribe a un usuario en mensajes SMS/de texto.",
        "El Programa de SMS de Atención al Cliente de Qualified Commercial envía confirmaciones y recordatorios de citas, enlaces seguros de acceso y verificación, solicitudes de conexión bancaria, de documentos y de firmas, avisos de elementos faltantes, actualizaciones del estado del expediente y de la documentación para prestamistas, alertas de seguridad de la cuenta y respuestas de asistencia. Solo enviamos estos mensajes cuando el titular del número otorga su consentimiento afirmativo y por separado mediante un control de SMS de Atención al Cliente sin marcar. Los mensajes promocionales requieren un control distinto y sin marcar de consentimiento para mercadotecnia.",
        "El consentimiento SMS es opcional y no es condición para comprar, solicitar o recibir financiamiento ni usar la plataforma. La frecuencia de los mensajes varía según la actividad de la cuenta y del expediente de financiamiento. Pueden aplicarse tarifas de mensajes y datos. Responda STOP para darse de baja y HELP para obtener ayuda, o escriba a support@qualifiedcommercial.com. Twilio, AWS End User Messaging u otro proveedor que actúe exclusivamente en nuestro nombre pueden entregar los mensajes de texto. Darse de baja no cierra el expediente. Las comunicaciones necesarias continúan por correo electrónico.",
        "No se vende, alquila ni comparte información de teléfonos móviles, números de teléfono, datos de inscripción voluntaria en SMS ni consentimientos para recibir SMS con terceros o afiliados para sus propios fines de mercadotecnia o promoción. Solo se divulga información de teléfonos móviles a los proveedores de servicios que entregan mensajes y dan soporte al programa de mensajería, exclusivamente con ese fin operativo.",
      ],
    },
    {
      heading: "8. Aplicación móvil y notificaciones automáticas",
      paragraphs: [
        "La aplicación móvil puede enviar notificaciones automáticas sobre la actividad de la cuenta, novedades del expediente, tareas de la IA, documentos faltantes, solicitudes de firma, estado de la presentación al prestamista, alertas de seguridad y avisos del servicio. Las notificaciones automáticas pueden gestionarse desde la configuración del dispositivo o de la aplicación. Desactivarlas puede afectar la capacidad del usuario para recibir actualizaciones a tiempo.",
      ],
    },
    {
      heading: "9. Firmas electrónicas y registros electrónicos",
      paragraphs: [
        "QualifiedCommercial puede presentar electrónicamente autorizaciones, divulgaciones, consentimientos, formularios de pago, autorizaciones de consultas de crédito, autorizaciones para presentar documentación a prestamistas y otros registros. Al firmar electrónicamente o hacer clic para aceptar, el usuario acepta que las firmas electrónicas, casillas de verificación, nombres escritos con el teclado, firmas trazadas a mano, acciones de firma con un clic, confirmaciones mediante claves de un solo uso (OTP) y acciones similares pueden ser jurídicamente vinculantes y utilizarse para documentar el consentimiento.",
        "La plataforma puede registrar la identidad, correo electrónico y teléfono del firmante, la dirección IP, el dispositivo o navegador, la fecha y hora, la versión del documento, el texto del consentimiento, el historial de auditoría y el PDF o certificado final. Los usuarios pueden solicitar una copia en papel o retirar el consentimiento electrónico contactando a QualifiedCommercial. Retirarlo puede retrasar o impedir que se complete el expediente.",
      ],
    },
    {
      heading: "10. Autorización de pago y de uso de tarjeta de crédito",
      paragraphs: [
        "Si el usuario autoriza una tarjeta de crédito o un método de pago, autoriza el cargo o pago de acuerdo con el monto, el fin, el plazo y las condiciones que se indiquen en la pantalla de autorización o en la autorización firmada. Siempre que sea posible, QualifiedCommercial debe procesar los pagos mediante sistemas que utilicen tokens o estén alojados por un proveedor. QualifiedCommercial no almacena intencionalmente códigos CVV/CVC y no debe almacenar números completos de tarjeta sin procesar en su base de datos ni en archivos PDF firmados. Los registros de pago pueden mostrar la marca de la tarjeta, los últimos cuatro dígitos, el mes y año de vencimiento, el identificador de pago (token) o de referencia, el monto autorizado, el fin, la fecha y hora y el registro de auditoría.",
      ],
    },
    {
      heading: "11. Privacidad, publicidad y reorientación publicitaria",
      paragraphs: [
        "QualifiedCommercial no vende a cambio de dinero información de prestatarios, datos de posibles clientes que hayan subido profesionales inmobiliarios ni información de contacto de clientes. QualifiedCommercial puede usar Meta/Facebook, Google Ads, cookies, píxeles, kits de desarrollo de software (SDK) y herramientas similares para análisis, reorientación publicitaria, medición de conversiones y publicidad. Los anuncios dirigidos a visitantes anteriores pueden aparecer entre las publicaciones que ve el usuario o en otros espacios digitales. Algunas leyes pueden clasificar ciertas actividades de reorientación publicitaria o análisis como publicidad dirigida o intercambio de información, aunque no se venda información a cambio de dinero. Los usuarios pueden consultar sus opciones en la Política de privacidad.",
      ],
    },
    {
      heading: "12. Seguridad, cifrado e interrupciones del servicio",
      paragraphs: [
        "QualifiedCommercial utiliza cifrado y controles de seguridad diseñados para proteger los datos. Sin embargo, ningún sistema es totalmente seguro. La plataforma puede quedar fuera de servicio o sufrir demoras, disminución del rendimiento o interrupciones por fallas de AWS, interrupciones de proveedores externos, problemas de los operadores de telefonía móvil, fallas de internet, mantenimiento, incidentes de seguridad, defectos del software u otras causas. QualifiedCommercial no es responsable de las decisiones de los prestamistas, la asistencia para la administración de préstamos después del cierre ni las interrupciones de terceros fuera de su control.",
      ],
    },
    {
      heading: "13. Sin asistencia para la administración del préstamo después del cierre",
      paragraphs: [
        "Después del cierre de un préstamo o de su transferencia a una entidad de crédito, administrador de préstamos, socio de financiamiento o tercero, el prestamista, el administrador del préstamo o el tercero correspondiente se encarga de la administración posterior al cierre, el procesamiento de pagos, las consultas sobre cuentas de depósito en garantía, los estados de liquidación del préstamo, las controversias sobre su administración, las solicitudes de modificación y la atención al cliente del prestamista. QualifiedCommercial no se presenta como el departamento de atención al cliente o de administración de préstamos del prestamista, salvo que un acuerdo escrito por separado para la administración del préstamo lo indique expresamente.",
      ],
    },
    {
      heading: "14. Contacto",
      paragraphs: [
        "Puede enviar preguntas sobre esta divulgación a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, o por correo electrónico a support@qualifiedcommercial.com.",
      ],
    },
  ],
};
