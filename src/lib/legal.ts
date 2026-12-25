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
// Privacy v1.3 and Terms and Disclosure v1.2 (Effective 2026-12-25) update
// the mailing address and align the bank disclosures with the public policy.

export const TERMS_VERSION = "2026-12-25";
export const PRIVACY_VERSION = "2026-12-25";
export const DISCLOSURE_VERSION = "2026-12-25";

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
// Privacy Policy and Financial Privacy Notice — v1.3 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const PRIVACY_POLICY: LegalDocument = {
  title: "Privacy Policy and Financial Privacy Notice",
  effectiveDate: "December 25, 2026",
  preamble:
    'Qualified Commercial LLC ("Qualified Commercial", "we", "us", or "our"), a New Jersey limited liability company. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.3.',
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
    'Qualified Commercial LLC ("Qualified Commercial", "nosotros", "nos" o "nuestro"), una sociedad de responsabilidad limitada de Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.3.',
  sections: [
    {
      heading: "Plain-English Summary",
      paragraphs: [
        "LLC comercial calificado no vende información de plomo ni información de prestatario. Utilizamos información para operar la plataforma, comunicar cuentas y archivos de financiación, realizar revisión interna de archivos, preparar paquetes de prestamistas, apoyar flujos de trabajo asistidos por AI, y enviar paquetes validados a determinadas empresas de préstamos o proveedores de servicios autorizados. Algunas herramientas publicitarias y analíticas pueden considerarse publicidad específica o compartirlas bajo algunas leyes de privacidad; las opciones de exclusión se describen a continuación.",
      ],
    },
    {
      heading: "1. Alcance",
      paragraphs: [
        "Esta Política de Privacidad y Aviso de Privacidad Financiera explica cómo Qualified Commercial LLC recopila, utiliza, protege, retiene y divulga información a través del sitio web comercial Qualified, portal web, aplicaciones móviles, herramientas de mensajería, flujos de envío electrónico, herramientas de financiación asistidas por AI, flujos de trabajo de agente/realizador y servicios relacionados. Se aplica a prestatarios, propietarios de negocios, garantes, profesionales inmobiliarios, corredores, agentes, usuarios internos y otros usuarios de la plataforma.",
        "Esta política tiene por objeto abarcar información personal, información financiera, información personal no pública, documentos cargados a un archivo de financiación, comunicaciones, registros de consentimiento, datos de dispositivos y registros operacionales conexos. Debe leerse junto con los Términos y Condiciones, la Divulgación de Financiación/AI/Communicaciones y el paquete de autorización de firmas.",
      ],
    },
    {
      heading: "2. Información que recopilamos",
      paragraphs: [
        "Información de la cuenta, incluyendo nombre, nombre de empresa, dirección de correo electrónico, número de teléfono, función, información de inicio de sesión, preferencias de contacto y estado de cuenta.",
        "Información sobre la financiación de archivos, incluida la dirección de bienes, la finalidad del préstamo, la cantidad solicitada, los valores estimados, los estados bancarios, los documentos de entidad, los documentos fiscales, los documentos financieros, la información relacionada con el crédito, la información sobre identidad, los documentos de bienes raíces y otra información suministrada por un usuario, agente, agente, agente, agente, corredor o representante autorizado.",
        "Información del banco comercial conectado, cuando un usuario elige vincular una cuenta a través de Plaid, Inc., incluido el nombre de la institución financiera, el nombre de la cuenta y los últimos cuatro dígitos, y la información específica del producto seleccionada para ese archivo de financiamiento. Plaid Assets puede proporcionar la identidad de la cuenta, los saldos y hasta 210 días de historial de transacciones para un informe de activos de suscripción. Plaid Statements puede proporcionar archivos PDF de estados de cuenta elaborados por el banco disponibles para un rango solicitado de hasta veinticuatro meses. Un archivo puede utilizar cualquiera de los productos o ambos.",
        "Registros de autorización de conexión bancaria, incluyendo el texto de divulgación mostrado, su versión, la fecha y hora de autorización, dirección IP, información del dispositivo y la identidad de la persona que autorizó la conexión.",
        "Autorización de crédito e información de subescritura, incluidos los registros de consentimiento, estado de autorización de tiradas de crédito, resultados de revisión de archivos internos, observaciones generadas por AI, notas de subescritura, estado de paquete de prestamistas y respuestas prestamistas.",
        "Información de autorización de pago y tarjeta de crédito, incluyendo la cantidad autorizada, propósito de pago, marca de tarjeta, los últimos cuatro dígitos, mes de vencimiento/año, ficha de pago o referencia de procesador, información de facturación y registros de autorización/audita. No almacenamos intencionadamente códigos CVV/CVC y no debemos almacenar números completos de tarjetas crudas en la base de datos QualifiedCommercial.",
        "Información de comunicaciones, incluyendo correos electrónicos, mensajes SMS/texto, notificaciones móviles de empuje, mensajes en la aplicación, transcripciones de chat, notas de llamada, tickets de soporte, estados de entrega, registros de entrada y exclusión, y registros de campaña/notificación.",
        "Información de dispositivos y uso, incluyendo dirección IP, navegador, sistema operativo, tipo de dispositivo móvil, versión de aplicación, zona horaria, páginas/pantallas vistas, datos de sesión, clics, eventos de consentimiento y registros del sistema.",
        "Información publicitaria y analítica, incluyendo identificadores de cookies, eventos de píxeles, interacciones de anuncios, datos fuente/medio/campaña, audiencias retargeting, eventos de conversión y analítica agregada de herramientas como Meta/Facebook, Google Ads y plataformas similares.",
        "Real estate professional lead/client information uploaded by a realtor, broker, or agent, including lead/contact details, client notes, task status, file stage, communications, and delegated AI pipeline instructions.",
        "Registros de firma electrónica, incluyendo la versión de documento, identidad de firma, método de firma, confirmación de la casilla de verificación, dirección IP, datos del dispositivo, timetamp, pista de auditoría, PDF final, certificado de terminación, y registro de documentos de hash o integridad.",
      ],
    },
    {
      heading: "3. Cómo utilizamos la información",
      paragraphs: [
        "Para crear, mantener y asegurar cuentas de usuario y archivos de financiación.",
        "Verificar identidad, autoridad, consentimiento y elegibilidad para utilizar la plataforma.",
        "Para realizar un examen interno de los archivos, análisis asistidos por AI, validación de documentos, examen de escenarios y evaluación preliminar de la financiación.",
        "Preparar, organizar y enviar paquetes de prestamistas validados a determinadas empresas de préstamos de terceros, socios de financiación, procesadores, subscriptores y proveedores de servicios para una revisión real de subescritura y financiación.",
        "Para obtener, documentar y retener autorizaciones para pagos de tarjetas de crédito, tiradas de crédito duro, intercambio de archivos, firmas electrónicas, registros electrónicos, comunicaciones SMS/email/push y avisos de cuenta relacionados.",
        "Para comunicarse por correo electrónico, mensaje SMS/texto, teléfono, notificación de empuje, mensaje de aplicación y otros canales sobre cuentas, archivos pendientes, solicitudes de documentos, firmas, actualizaciones de financiación, actividad de plataforma y anuncios de servicio.",
        "Apoyar los flujos de trabajo de agentes, corredores y agentes, incluida la delegación de tuberías AI, seguimiento de tareas, participación de los clientes y preparación de archivos.",
        "Proporcionar asistencia al cliente, solución de problemas, vigilancia de la seguridad, prevención del fraude, revisión del cumplimiento y registros de auditoría.",
        "Para mejorar la plataforma, entrenar flujos de trabajo internos, medir el rendimiento, analizar la actividad de conversión, depurar errores y desarrollar nuevas características.",
        "Para ejecutar publicidad, retargeting, medición, atribución y gestión del público a través de herramientas como Meta/Facebook y Google Ads, sujetos a derechos de exclusión y derecho aplicable.",
        "To comply with law, enforce agreements, respond to lawful requests, protect rights, investigate misuse, and defend claims.",
      ],
    },
    {
      heading: "4. Ayuda a subescribir y automatizar",
      paragraphs: [
        "CalificadoCommercial utiliza herramientas asistidas por AI para revisar archivos, identificar la información que falta, producir observaciones, apoyar la preparación de subescrituras, ayudar a los agentes a gestionar los oleoductos y generar comunicaciones internas o orientadas a prestatarios. La producción de IA puede ser incompleta, inexacta, retrasada, inconsistente o basada en información limitada. La producción de AI no es una aprobación definitiva de préstamos, decisión final de subescritura, asesoramiento jurídico, asesoramiento fiscal, evaluación, valoración, compromiso de prestar o instrucción de servicio.",
        "Las decisiones definitivas de préstamo, los términos de préstamo, las aprobaciones, las negaciones, las condiciones de crédito, las cerraduras de tarifas, las condiciones de los documentos y los servicios posteriores a la ejecución son controlados por el prestamista aplicable, la empresa de financiación, el prestador u otro tercero. LLC comercial calificado no representa que cada proyección, escenario, término interno, precalificación o recomendación generada por AI se cierre según lo previsto.",
      ],
    },
    {
      heading: "5. Cómo compartimos información",
      paragraphs: [
        "No vendemos prestatarios, plomo o información de cliente cargada de realtor por dinero. No utilizamos el realtor-uploaded conduce a solicitar o competir independientemente para ese cliente fuera de la relación y el propósito de archivo proporcionado a nosotros por el agente, corredor, o agente, excepto cuando el cliente se pone en contacto independiente con nosotros, la ley requiere acción, o la relación realtor/cliente ha sido autorizada por separado.",
        "Podemos divulgar información como sigue:",
        "Para determinadas empresas de préstamos, socios de financiación, procesadores, subscriptores, proveedores de crédito/reportación y proveedores de servicios cuando se valide, autorice o esté listo para una revisión por escrito.",
        "A proveedores que ayudan a operar la plataforma, incluidos alojamiento en la nube, infraestructura de AWS, Twilio, AWS End User Messaging u otro proveedor de mensajería para la entrega de mensajes de texto, entrega de correo electrónico, procesamiento de pagos, análisis, verificación de identidad, generación de documentos, firma electrónica, soporte al cliente y seguridad.",
        "A Plaid, Inc. (\"Plaid\") cuando un usuario elige conectar una cuenta bancaria comercial. Plaid actúa en nombre del usuario para recuperar los datos de los Activos, los PDF del Estado de Cuenta o ambos seleccionados para el archivo de financiación y autorizados por el usuario. Plaid recopila la información de inicio de sesión ingresada en la propia ventana de conexión de Plaid, junto con identificadores de cuenta, información autorizada de la cuenta y del producto, e información del dispositivo. Qualified Commercial no recibe ni almacena esas credenciales de inicio de sesión. Plaid es un controlador independiente de la información que recopila, y el uso que hace Plaid de esa información se rige por la Política de privacidad del usuario final de Plaid en https://plaid.com/legal/#end-user-privacy-policy en lugar de por esta política.",
        "Para Meta/Facebook, Google Ads y plataformas de publicidad/análisis similares para retargeting, seguimiento de conversiones, análisis y medición de campañas. Estas actividades pueden considerarse publicidad dirigida o compartir bajo algunas leyes de privacidad, aunque no vendemos información por dinero.",
        "A los agentes, corredores, agentes o representantes autorizados asociados con un archivo cliente, cuando sea necesario para gestionar el archivo, completar tareas, comunicarse con el cliente, o procesar una solicitud de financiación.",
        "To comply with law, legal process, regulatory inquiry, lender or investor review, fraud/security investigation, dispute resolution, or rights enforcement.",
        "In connection with a merger, financing, reorganization, sale, assignment, or transfer of business assets, subject to reasonable confidentiality and legal requirements.",
      ],
    },
    {
      heading: "6. Aviso de privacidad financiera",
      paragraphs: [
        "Debido a que la plataforma soporta flujos de trabajo de financiación comercial y inmobiliaria, tratamos información personal financiera y no pública con mayor cuidado.",
        "Todos los días con fines empresariales (operando cuentas, procesando archivos de financiación, preparando paquetes de prestamistas, respondiendo a solicitudes autorizadas, manteniendo registros): Sí, lo compartimos. Usted no puede limitar este intercambio donde se necesita para proporcionar el servicio, completar el flujo de trabajo de financiación, cumplir con la ley, o proteger la plataforma.",
        "Con prestamistas seleccionados, socios de financiación, proveedores de crédito/reportación, procesadores, suscriptores y proveedores de servicios para la revisión de subescritura y financiación: Sí, cuando se autorice o se necesite para un archivo. Usted puede dejar de utilizar el servicio o retirar el consentimiento antes de la presentación cuando sea posible, pero la retirada puede prevenir la revisión de la financiación.",
        "Para nuestro propio marketing, retargeting, medición de conversión y mejora de plataformas: Sí, limitado a usos permitidos. Usted puede optar por salir de emails de marketing, marketing de SMS, notificaciones de empuje, cookies y publicidad dirigida como se describe a continuación.",
        "Conectar una cuenta bancaria es opcional. En su lugar, un usuario puede cargar estados de cuenta en formato PDF elaborados por el banco, incluso cuando una institución no admite Plaid Statements, y podemos procesar un archivo de financiación utilizando la evidencia disponible para su revisión.",
        "Para cada archivo de financiación, el personal autorizado selecciona Plaid Assets, Plaid Statements o ambos, y el usuario ve y autoriza el alcance seleccionado antes de conectarse. La conexión es de solo lectura y no puede mover fondos, iniciar pagos ni crear cargos. Plaid Assets puede proporcionar saldos y hasta 210 días de historial de transacciones para un informe de activos de suscripción. Plaid Statements puede proporcionar archivos PDF de estados de cuenta producidos por el banco disponibles para un rango solicitado de hasta veinticuatro meses.",
        "La información seleccionada puede actualizarse aproximadamente cada treinta días mientras el producto aplicable permanece habilitado y el banco permanece conectado. La información recuperada a través de Plaid se almacena con el archivo de financiación y puede ser revisada por las mismas herramientas de suscripción humana y asistidas por IA que se utilizan para la evidencia cargada. La propia colección de Plaid se rige por su Política de privacidad del usuario final en https://plaid.com/legal/#end-user-privacy-policy, y Plaid mantiene controles de usuario final en https://my.plaid.com.",
        "Un usuario puede solicitarnos que desconectemos una cuenta bancaria vinculada en cualquier momento enviando un correo electrónico a support@qualifiedcommercial.com. La desconexión o desactivación de un producto detiene la recuperación futura de esa conexión o producto. La evidencia ya recuperada sigue siendo parte del expediente de financiación como se describe en Retención de datos.",
        "Con compañías no afiliadas para su comercialización independiente sin relación a su solicitud de financiación: No.",
        "Realtor-uploaded leads or client contacts sold to unrelated third parties: No, no vendemos esos leads o contactos.",
      ],
    },
    {
      heading: "7. Comunicaciones, SMS, correo electrónico y notificaciones de empuje",
      paragraphs: [
        "Enviamos dos tipos distintos de mensaje de texto y los tratamos como dos permisos distintos. Los mensajes de cuenta y aplicación se relacionan con un archivo de financiación que usted o su representante abrió: enlaces seguros para conectar una cuenta bancaria, solicitudes de documentos, solicitudes de firma, actualizaciones de estado y mensajes de seguridad o login. Los mensajes promocionales y de marketing son anuncios de nuevos programas de préstamos, actualizaciones de tarifas y ofertas. Aceptar a uno no le conviene al otro, y cada uno es solicitado en su propia casilla de verificación.",
        "Proporcionar un número móvil, crear una cuenta, aceptar una invitación, iniciar un expediente de financiamiento o usar la plataforma no inscribe por sí solo a nadie en mensajes de texto. Enviamos mensajes de cuenta y solicitud únicamente después de que el propietario del número móvil otorgue un consentimiento afirmativo y separado mediante un control de SMS transaccional sin marcar. El consentimiento SMS es opcional y no es condición de compra, solicitud o recepción de financiamiento, ni del uso de la plataforma; el correo electrónico permanece disponible para las comunicaciones necesarias del expediente.",
        "Enviamos mensajes de mercadotecnia únicamente cuando el destinatario ha otorgado consentimiento expreso previo por escrito al marcar un control separado y sin marcar específico para esos mensajes. El consentimiento para recibir mensajes de mercadotecnia no es condición de compra, solicitud de financiamiento ni de recibir nuestros servicios. Puede rechazarlo y continuar usando todos nuestros servicios.",
        "La frecuencia del mensaje varía. Las tasas de mensajes y datos pueden aplicarse. Responder STOP a cualquier mensaje para darse de baja, y usted recibirá una confirmación de que no se enviarán más mensajes. Responder Ayuda a cualquier mensaje, o correo electrónico support@qualifiedcommercial.com, para ayuda. Los transportistas no son responsables de mensajes retrasados o no entregados.",
        "Ninguna información móvil, número de teléfono o consentimiento SMS se vende, alquila o comparte con terceros o afiliados para su propio marketing o fines promocionales. Los números de teléfono y los registros de consentimiento sólo se comparten con los proveedores de mensajería que entregan los mensajes en nuestro nombre, y esos proveedores se limitan contractualmente a ese propósito solo. El consentimiento para recibir mensajes de texto de nosotros nunca es transferido a ninguna otra parte.",
        "Cuando un representante comercial calificado recoge su consentimiento en persona, registramos quién lo obtuvo, la redacción exacta que accedió, la fecha y hora, y la dirección de red del dispositivo en el que fue introducido. Usted puede solicitarnos una copia de ese registro, o pedirnos que borremos su número, en cualquier momento contactando support@qualifiedcommercial.com.",
        "Optar fuera de los mensajes de texto no te excluye de correo electrónico. Los correos electrónicos de transacciones y cuentas continúan mientras tenga un archivo activo con nosotros, porque llevan cosas como solicitudes de documentos y firmas que el archivo no puede continuar sin. Usted puede darse de baja de emails de marketing usando el enlace de suscripción en cualquiera de ellos. Las notificaciones de empuje móvil se controlan a través de la configuración de su dispositivo o aplicación.",
      ],
    },
    {
      heading: "8. Cookies, Pixels, Retargeting y Publicidad",
      paragraphs: [
        "Podemos utilizar cookies, píxeles, SDKs, etiquetas y tecnologías similares de Meta/Facebook, Google Ads, proveedores de análisis y otros socios para medir el tráfico, entender el uso de la plataforma, mejorar campañas, convertir atributos y mostrar anuncios de retargeting. Los anuncios de retargeting pueden aparecer en la alimentación de redes sociales del usuario, resultados de búsqueda, colocación de pantallas u otros canales digitales después de interactuar con QualifiedCommercial.",
        "Estas tecnologías pueden procesar identificadores de dispositivos, dirección IP, información del navegador, datos de eventos, páginas/pantallas visitadas y identificadores de campaña. No utilizamos estas herramientas para vender información de plomo o listas de clientes cargadas de realtor. Los usuarios pueden controlar las cookies a través de la configuración del navegador, la configuración del dispositivo, los opt-outs de la plataforma, las herramientas de preferencia de anuncios o contactándonos en el correo electrónico que aparece en esta política.",
      ],
    },
    {
      heading: "9. Seguridad y cifrado",
      paragraphs: [
        "Utilizamos salvaguardias administrativas, técnicas y físicas diseñadas para proteger la información, incluyendo el cifrado en tránsito y en reposo cuando proceda, controles de acceso, permisos basados en roles, controles de autenticación, registro, monitoreo, respaldos y revisión de proveedores. Ningún sistema puede garantizarse completamente seguro. Los usuarios son responsables de proteger sus credenciales de inicio de sesión, dispositivos, cuentas de correo electrónico y números de teléfono.",
        "Podemos utilizar AWS y otros proveedores de infraestructura. La plataforma puede experimentar tiempo de inactividad, latencia, acceso interrumpido, retrasos de datos, retrasos de mensajes, o rendimiento degradado debido a los outages AWS, problemas de proveedores externos, mantenimiento, eventos de ciberseguridad, salidas de Internet, problemas de transportista móvil u otras condiciones fuera de nuestro control.",
      ],
    },
    {
      heading: "10. Sensitive Data and Data Minimization",
      paragraphs: [
        "Buscamos minimizar la información sensible cuando sea posible. Sin embargo, los archivos de financiación, las autorizaciones de crédito, los estados bancarios, los registros fiscales, los documentos de identidad, los documentos de entidad, los documentos de propiedad y otros registros cargados pueden contener información confidencial necesaria para evaluar, preparar o presentar un paquete de financiación. Utilizamos controles de cifrado y acceso para esos registros y limitamos el acceso al personal autorizado, los representantes, los proveedores de servicios y las partes prestadoras seleccionadas que necesitan la información para el flujo de trabajo de financiación.",
        "Los datos de la tarjeta de pago deben manejarse a través de proveedores de pagos tokenizados o anfitriones cuando sea posible. No almacenamos intencionalmente códigos CVV/CVC después de la autorización y no debemos almacenar números completos de tarjetas en bases de datos de plataformas o PDF firmados.",
      ],
    },
    {
      heading: "11. Retención de datos",
      paragraphs: [
        "Retenemos información durante el tiempo que sea razonablemente necesario para operar la plataforma, mantener registros de cuentas y fondos, cumplir con obligaciones legales y reglamentarias, apoyar el examen del prestamista o del inversionista, autorizar documentos, resolver controversias, aplicar acuerdos, prevenir fraude y mantener vías de auditoría. Los períodos de retención pueden variar según el tipo de registro, el requisito del prestamista, la ley y las necesidades empresariales.",
      ],
    },
    {
      heading: "12. Opciones y derechos de los usuarios",
      paragraphs: [
        "Las solicitudes de acceso o corrección pueden enviarse a support@qualifiedcommercial.com.",
        "Los usuarios pueden solicitar que se suprima cierta información de la cuenta, con sujeción a requisitos legales, de seguridad, transaccionales, financieros, de auditoría, prestamistas, reglamentarios y de retención de registros.",
        "Los usuarios pueden optar por no recibir emails de marketing a través de enlaces de suscripción donde se proporciona.",
        "Los usuarios pueden cancelar cualquier programa SMS en cualquier momento respondiendo STOP. Cancelar SMS no cierra un expediente de financiamiento; las comunicaciones necesarias pueden continuar por correo electrónico.",
        "Los usuarios pueden controlar notificaciones de impulso móvil a través de ajustes de dispositivo o aplicación.",
        "Los usuarios pueden gestionar cookies y retargeting a través de ajustes de navegador/dispositivo y herramientas de preferencia de plataformas de anuncios.",
        "Retirar una autorización obligatoria que no sea de SMS puede impedirnos continuar un expediente, enviar un paquete a prestamistas o proporcionar la función cubierta por esa autorización.",
      ],
    },
    {
      heading: "13. Niños",
      paragraphs: [
        "La plataforma está destinada a negocios, bienes raíces, financiación y uso profesional por adultos. No está dirigido a niños menores de 13 años y no recopilamos a sabiendas información personal de niños menores de 13 años.",
      ],
    },
    {
      heading: "14. Cambios en esta política",
      paragraphs: [
        "Podemos actualizar esta política de vez en cuando. La versión y la fecha efectiva arriba identifican la política actual. El uso continuado de la plataforma después de una actualización significa que el usuario acepta la política actualizada, excepto cuando la ley requiere un aviso o consentimiento adicional.",
      ],
    },
    {
      heading: "15. Contacto",
      paragraphs: [
        "Preguntas, solicitudes, instrucciones de exclusión o preocupaciones de privacidad pueden enviarse a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Terms and Conditions — v1.2 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const TERMS_AND_CONDITIONS: LegalDocument = {
  title: "Terms and Conditions",
  effectiveDate: "December 25, 2026",
  preamble:
    "Qualified Commercial LLC, formed in New Jersey. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.2. These Terms contain limitations of liability, user responsibility requirements, electronic communication consent, AI limitations, payment authorization terms, service availability limits, arbitration and class action waiver provisions. Please read them carefully before using the platform.",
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
    "Qualified Commercial LLC, formada en Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.2. Estos Términos contienen limitaciones de responsabilidad, requisitos de responsabilidad del usuario, consentimiento para comunicaciones electrónicas, limitaciones de IA, términos de autorización de pago, límites de disponibilidad del servicio, arbitraje y renuncia a acciones colectivas. Léalos cuidadosamente antes de usar la plataforma.",
  sections: [
    {
      heading: "1. Aceptación de los términos",
      paragraphs: [
        "Estos Términos y Condiciones son un acuerdo vinculante entre el usuario y LLC comercial calificado. Al crear una cuenta, acceder a la plataforma, utilizar la aplicación móvil, invitar a un cliente, subir un documento, delegar tareas a AI, firmar electrónicamente, autorizar comunicaciones, enviar un archivo de financiación o utilizar QualifiedCommercial, el usuario acepta estos Términos.",
        "Si un usuario actúa en nombre de una empresa, prestatario, cliente, garante, agente, agente u otra organización, el usuario representa que tienen autoridad para vincular a esa persona u organización y para proporcionar información, consentimientos, documentos e instrucciones a través de la plataforma.",
      ],
    },
    {
      heading: "2. Descripción de los servicios",
      paragraphs: [
        "CalificadoCommercial proporciona una plataforma tecnológica para los flujos de trabajo de financiación comercial y inmobiliaria. La plataforma puede incluir la ingesta de clientes, la recogida de documentos, la revisión de archivos con ayuda de inteligencia artificial, la auditoría interna de archivos, la gestión de tareas, herramientas de gestión de proyectos, notificaciones móviles, flujos de trabajo de firma electrónica, flujos de trabajo de autorización de pago, herramientas de comunicación, preparación de paquetes de prestamistas y presentación de paquetes validados a determinadas empresas de préstamos de terceros o socios de financiación.",
        "A menos que un acuerdo escrito aparte establezca lo contrario, Qualified Commercial LLC no es el prestamista, prestador, oficina de crédito, agencia de informes de consumidores, evaluador, empresa de títulos, agente de liquidación, proveedor de seguros, asesor fiscal, abogado, CPA, o proveedor de atención al cliente de servicios de préstamo post-closing.",
      ],
    },
    {
      heading: "3. Eligibilidad y responsabilidad de cuentas",
      paragraphs: [
        "Los usuarios deben proporcionar información precisa, actualizada y completa.",
        "Los usuarios deben mantener la confidencialidad de las credenciales de inicio de sesión, dispositivos, cuentas de correo electrónico y números de teléfono utilizados para la verificación.",
        "Los usuarios deben actualizar rápidamente la información de la cuenta y financiar la información de los archivos si cambia.",
        "Los usuarios no pueden imitar a otra persona, subir información no autorizada, mal uso de la plataforma, interferir con seguridad o intentar acceder a archivos sin permiso.",
        "Los usuarios son responsables de la actividad en sus cuentas, incluyendo la actividad de empleados, asistentes, miembros del equipo, contratistas o representantes autorizados.",
      ],
    },
    {
      heading: "4. Archivos de financiación, paquetes de prestamistas y ninguna garantía de aprobación",
      paragraphs: [
        "Proyecciones de financiación, plazos estimados de préstamo, observaciones generadas por IA, escenarios internos de subescritura, estimaciones de pagos, hipótesis de tasas, estimaciones de apalancamiento, estimaciones de HUD, cálculos de DSCR/LTV/LTC y productos similares son preliminares e informativos. No son aprobaciones finales, compromisos para prestar, candados de tarifas, hojas de plazo vinculantes, evaluaciones, valoraciones, opiniones jurídicas, asesoramiento fiscal o garantías de cierre.",
        "La aprobación final, los precios, las condiciones, las decisiones de crédito, los requisitos de documentación, el tratamiento de valoración, las cerraduras de tarifas, las excepciones, la financiación y el servicio son controlados por el prestamista aplicable, la empresa prestamista, el socio de financiación, el prestador, el inversor o el proveedor de terceros. Las proyecciones de préstamos y los términos internos pueden no cerrarse según lo previsto debido a los cambios de mercado, los cambios de crédito, las cuestiones colaterales, los cambios de las tasas, las superposiciones de los prestamistas, las condiciones de propiedad, las demoras de terceros, las demoras de los documentos, los retrasos en el préstamo, las demoras humanas en fijar las tasas u otros factores.",
      ],
    },
    {
      heading: "5. Asistencia AI y supervisión del usuario",
      paragraphs: [
        "CalificadoCommercial puede utilizar sistemas asistidos por IA para analizar la información, identificar documentos perdidos, ayudar a preparar paquetes, redactar comunicaciones, apoyar revisión por escrito, resumir archivos, gestionar flujo de trabajo, y ayudar a los compradores / corredores/agentes. AI puede cometer errores. AI puede producir resultados incompletos, inexactos, obsoletos, inconsistentes o inapropiados. Los usuarios deben revisar la salida AI antes de confiar en ella, enviarla, enviarla o utilizarla en un archivo de financiación.",
        "AI no sustituye la revisión humana, la subescritura del prestamista, la revisión legal, la revisión fiscal, el juicio profesional o la responsabilidad del usuario. Los usuarios siguen siendo responsables de verificar la información, supervisar las tareas delegadas, corregir errores, confirmar los consentimientos y determinar si un archivo está listo para la presentación del prestamista.",
      ],
    },
    {
      heading: "6. Realtor, Broker, Agente y Obligaciones Profesionales de Usuario",
      paragraphs: [
        "Realtors, brokers, agents, and other professional users are responsible for maintaining their client relations, securing authority to upload client information, obtaining required consents, supervising the AI pipeline, reviewing delegated tasks, verifying communications, and ensuring that their use of the platform cumples with real estate, lending, advertising, privacy, professional, and consumer protection obligations that apply to them.",
        "CalificadoCommercial no venderá pistas cargadas de realtor o contactos de clientes, y no intentará hacer negocios con esos clientes fuera de la relación proporcionada por el agente, corredor o agente, excepto cuando el cliente se ponga en contacto independiente CalificadoCommercial, se proporciona una autorización separada, la relación ya no es aplicable, o la ley requiere acción. CalificadoCommercial puede comunicarse con los clientes que sean necesarios para operar la plataforma, tareas completas delegadas por el usuario profesional, obtener documentos/signaturas, procesar archivos de financiación y enviar paquetes de prestamistas autorizados.",
      ],
    },
    {
      heading: "7. Programa SMS de Atención al Cliente de Qualified Commercial",
      paragraphs: [
        "El Programa SMS de Atención al Cliente de Qualified Commercial envía comunicaciones transaccionales de la cuenta y del expediente, incluidas confirmaciones y recordatorios de citas, enlaces seguros de acceso y verificación, solicitudes de conexión bancaria, documentos y firmas electrónicas, avisos de elementos faltantes, actualizaciones del expediente y del paquete para el prestamista, alertas de seguridad y respuestas de soporte. Los mensajes promocionales, incluidos anuncios de programas, actualizaciones de tasas y ofertas, pertenecen a un programa de mercadotecnia separado con consentimiento independiente.",
        "Proporcionar un número móvil, crear una cuenta, aceptar una invitación, iniciar un expediente de financiamiento o usar la plataforma no inscribe a una persona en ninguno de los programas de mensajes de texto. Inscribimos un número móvil únicamente después de que su propietario otorgue un consentimiento afirmativo y separado mediante un control sin marcar para el programa correspondiente. Seleccionar el control de Atención al Cliente no selecciona el control de mercadotecnia. El consentimiento SMS es opcional y no es condición de compra, solicitud o recepción de financiamiento, ni del uso de la plataforma; las comunicaciones necesarias del expediente pueden continuar por correo electrónico.",
        "Cuando un representante comercial calificado recoge el consentimiento durante una visita en persona, la persona que responde al número móvil debe ser la que marca las casillas o quien declara su acuerdo con el representante, y registramos la redacción exacta mostrada, el representante que lo obtuvo, la fecha y hora, y la dirección de red del dispositivo utilizado. Un representante no puede inscribir un número en nombre de otra persona sin el acuerdo expreso de esa persona.",
        "La frecuencia de los mensajes varía según la actividad de la cuenta y del expediente de financiamiento. Pueden aplicarse tarifas de mensajes y datos. Responda STOP para cancelar la suscripción; recibirá un mensaje de confirmación. Responda HELP para obtener ayuda o escriba a support@qualifiedcommercial.com. Los operadores no son responsables por mensajes demorados o no entregados. Los mensajes de texto son entregados por Twilio, AWS End User Messaging u otro proveedor de mensajería que actúa únicamente en nuestro nombre.",
        "Ninguna información móvil, número de teléfono, dato de suscripción SMS o consentimiento SMS se vende, alquila o comparte con terceros o afiliados para sus propios fines de mercadotecnia o promoción. Divulgamos información móvil únicamente a proveedores que entregan y apoyan nuestro programa de mensajería, y solo para ese propósito operativo. El consentimiento para recibir nuestros mensajes de texto nunca se transfiere a otra parte.",
        "El darse de baja de los mensajes de texto no le descríbete del correo electrónico. El correo electrónico relacionado con la cuenta y el archivo continúa mientras un archivo está activo, porque lleva solicitudes que el archivo no puede proceder sin. El email de marketing lleva un enlace de suscripción en cada mensaje. Las notificaciones de empuje se controlan en el dispositivo o la configuración de la aplicación.",
      ],
    },
    {
      heading: "8. Electronic Records and E-Signatures",
      paragraphs: [
        "Los usuarios aceptan realizar transacciones electrónicamente, recibir registros electrónicos, firmar documentos electrónicamente y recibir copias a través de la plataforma o correo electrónico. Las firmas electrónicas, los reconocimientos de la casilla de verificación, nombres escritos, firmas dibujadas, acciones de clic a firma, confirmaciones de OTP y acciones similares pueden tratarse como firmas, consentimientos, autorizaciones y registros.",
        "La plataforma puede capturar nombre de firma, correo electrónico, teléfono, ID de usuario, dirección IP, dispositivo/browser, timetamp, lenguaje de consentimiento, versión de documento, método de firma, pista de auditoría y hash documento final. Los usuarios pueden solicitar copias de papel o retirar el consentimiento electrónico poniéndose en contacto con QualifiedCommercial, pero la retirada puede retrasar o prevenir el uso continuado de la plataforma, la terminación de la firma, la autorización de crédito, la autorización de pago o la presentación del paquete de prestamistas.",
      ],
    },
    {
      heading: "9. Tiradas de Crédito, Revisión de Archivos y Compartir Lender",
      paragraphs: [
        "La revisión interna de archivos puede incluir la información de revisión suministrada por el usuario, agente, agente, prestatario, garante o representante autorizado. La revisión interna de archivos no es necesariamente una investigación de crédito difícil. Una tirada de crédito duro requiere una autorización separada. Cuando un usuario autoriza una tirada de crédito duro, el usuario autoriza a QualifiedCommercial, su proveedor de crédito/reportación, y las partes prestamistas seleccionadas para obtener informes de consumo, informes de crédito, e información de crédito relacionada para la revisión de la financiación, subescritura, procesamiento, colocación, servicio o fines permisibles relacionados. Una investigación de crédito dura puede aparecer en un informe de crédito y puede afectar una puntuación de crédito.",
        "Cuando se valida un archivo de financiación y está listo para la redacción real, QualifiedCommercial puede presentar el paquete de préstamos, documentos e información relacionada con determinados prestamistas de terceros, empresas de préstamos, socios de financiación, procesadores, subscriptores, proveedores de crédito/reportación, y proveedores de servicios autorizados o necesarios para el flujo de trabajo de financiación.",
      ],
    },
    {
      heading: "10. Autorización de tarjetas de pago y crédito",
      paragraphs: [
        "Si un usuario proporciona información de pago o firma una autorización de tarjeta de crédito, el usuario autoriza a QualifiedCommercial o su procesador de pago a cobrar el método de pago autorizado para las cantidades, propósitos, fechas y términos divulgados en la autorización o pantalla de plataforma aplicable. Los datos de la tarjeta de pago deben procesarse utilizando métodos de pago tokenizados o alojados cuando sea posible. CalificadoCommercial no almacena códigos CVV/CVC intencionadamente y no debe almacenar números completos de tarjetas en bases de datos de plataformas o PDF firmados.",
        "Los usuarios son responsables de garantizar que la información de pago sea exacta y que estén autorizados a utilizar el método de pago. Los honorarios, reembolsos, reversales, recargos y cancelaciones se rigen por la autorización de pago aplicable, los términos de plataforma y cualquier acuerdo escrito separado.",
      ],
    },
    {
      heading: "11. Privacidad, Protección de Datos y Publicidad",
      paragraphs: [
        "El uso de la plataforma está sujeto a la Política de Privacidad y al Aviso de Privacidad Financiera. QualifiedCommercial no vende información de prestatarios ni información de prospectos cargada por agentes inmobiliarios. QualifiedCommercial puede utilizar proveedores como AWS, Twilio, AWS End User Messaging, proveedores de correo electrónico, procesadores de pagos, herramientas de firma electrónica y documentos, Meta/Facebook, Google Ads, proveedores de análisis y servicios similares para operar, proteger, comunicar, anunciar, volver a dirigir publicidad, medir y mejorar la plataforma.",
        "Los anuncios de retargeting pueden aparecer en la alimentación de redes sociales del usuario, resultados de búsqueda, colocación de pantallas u otros canales digitales. Algunas leyes de privacidad pueden tratar ciertas actividades de retargeting o análisis como publicidad compartida o dirigida incluso cuando no se vende información por dinero. Los usuarios pueden revisar las opciones de exclusión en la Política de Privacidad.",
      ],
    },
    {
      heading: "12. Disponibilidad de servicios y sistemas de terceros",
      paragraphs: [
        "La plataforma puede depender de AWS, proveedores de servicios de Internet, transportistas móviles, proveedores de SMS, proveedores de correo electrónico, procesadores de pagos, tiendas de aplicaciones, proveedores de IA, proveedores de crédito/reportación, prestamistas y otros terceros. CalificadoCommercial no garantiza disponibilidad ininterrumpida, libre de errores, segura o en tiempo real. La plataforma puede experimentar tiempo de inactividad, retrasos, interrupciones, fallos de mensajes, problemas de sincronización de datos, rendimiento degradado o pérdida de acceso debido al mantenimiento, outage de proveedores, outage de AWS, evento cibernético, emisión de transportistas, fallo de Internet, defecto de software o circunstancias más allá del control QualifiedCommercial.",
      ],
    },
    {
      heading: "13. Usos prohibidos",
      paragraphs: [
        "Presentar información falsa, engañosa, no autorizada, incompleta o fraudulenta.",
        "Cargar cliente, prestatario, garante, o dirigir información sin la autoridad o el consentimiento adecuados.",
        "Utilizar la plataforma para tomar decisiones ilícitas de crédito, préstamos, vivienda, publicidad o discriminación.",
        "Pasando por seguridad, raspando datos, ingeniería inversa, operaciones de perturbación o tratando de acceso no autorizado.",
        "Utilizar la producción de IA sin un examen humano adecuado cuando el resultado afecta a un cliente, prestatario, archivo de financiación, paquete de prestamistas, pago o obligación legal/cumplimiento.",
        "Enviar spam, textos ilegales, llamadas ilegales, comunicaciones engañosas o mensajes sin el consentimiento requerido.",
      ],
    },
    {
      heading: "14. Propiedad intelectual",
      paragraphs: [
        "CalificadoCommercial, su software, diseño de flujo de trabajo, características de tubería AI, plantillas, interfaces, texto, gráficos, branding, logos y materiales de plataforma son propiedad de LLC comercial calificado o sus licenciantes. Los usuarios reciben un derecho limitado, revocable, no excluyente y no transferible a utilizar la plataforma únicamente con fines autorizados.",
      ],
    },
    {
      heading: "15. Reclamaciones",
      paragraphs: [
        "La plataforma se proporciona en una base \"como está\" y \"como está disponible\". En la medida máxima permitida por la ley, QualifiedCommercial reclama garantías de mercadeo, aptitud para un propósito particular, título, no infringimiento, acceso ininterrumpido, operación sin errores, precisión de salida de IA, aprobación de financiación, disponibilidad de tarifas, aceptación de prestamistas, cierre, rentabilidad, exactitud de valoración o soporte de servicio posterior a cierre.",
      ],
    },
    {
      heading: "16. Limitación de la responsabilidad",
      paragraphs: [
        "En la medida máxima permitida por la ley, QualifiedCommercial no será responsable por indirect, incidental, especial, consecuencial, ejemplar, punitivo, lucro perdido, ingresos perdidos, oportunidades perdidas, pérdida de buena voluntad, pérdida de datos, interrupción de negocios, denegación de financiamiento, retraso de préstamo, cambio de tarifa, asunto de servicio, decisión de terceros prestamista, error de AI, retraso de mensajería, o daños de outage. CualificadoLa responsabilidad total del comercial por cualquier reclamación no excederá la cantidad pagada por el usuario a CualifiedCommercial por el servicio que da lugar a la reclamación durante los tres meses antes del evento, o cien dólares si no se pagó ninguna cantidad, a menos que la ley requiera un límite diferente.",
      ],
    },
    {
      heading: "17. Indemnización",
      paragraphs: [
        "Los usuarios aceptan defender, indemnizar y mantener inofensivo CalificadoCommercial, sus propietarios, oficiales, empleados, contratistas, proveedores de servicios, y afiliados de reclamaciones, pérdidas, pasivos, daños, costos y gastos derivados del contenido de usuario, cargas no autorizadas, información inexacta, uso indebido de la plataforma, violación de estos Términos, violación de derecho, disputas de cliente, fallos de consentimiento, obligaciones profesionales, disputas de pago o revisión de AI.",
      ],
    },
    {
      heading: "18. Ley de gobierno, arbitraje y exención de acción de clase",
      paragraphs: [
        "Estos Términos se rigen por las leyes de Nueva Jersey, sin tener en cuenta las normas de conflicto de ley. Antes de presentar una reclamación, las partes acuerdan intentar la resolución informal mediante notificación escrita enviada a support@qualifiedcommercial.com o la dirección de correo que se enumera anteriormente.",
        "Salvo las reclamaciones pequeñas, la propiedad intelectual, el alivio injuntivo o las reclamaciones que no puedan ser sometidas legalmente, las controversias se resolverán mediante arbitraje individual obligatorio administrado por la American Arbitration Association o un proveedor de arbitraje comparable seleccionado por QualifiedCommercial si AAA no está disponible. El arbitraje sólo se producirá a título individual. Las acciones de clase, los arbitrajes de clase, las acciones representativas, las acciones del abogado privado y los juicios del jurado se renuncian al máximo permitido por la ley.",
      ],
    },
    {
      heading: "19. Terminación",
      paragraphs: [
        "CalificadoCommercial puede suspender o terminar el acceso, eliminar contenido, características deshabilitadas o rechazar el servicio si un usuario viola estos Términos, crea riesgo, no paga cargos autorizados, comunicaciones de uso indebido, carga información no autorizada, amenaza la integridad de la plataforma, o si el servicio continuo no es comercial, legal o operacionalmente apropiado. La cancelación no elimina las obligaciones de pago, la retención de registros, los derechos de auditoría, las reclamaciones, las limitaciones, las disposiciones de arbitraje, la indemnización o las obligaciones que por naturaleza deben sobrevivir.",
      ],
    },
    {
      heading: "20. Contacto",
      paragraphs: [
        "Las preguntas sobre estos Términos pueden enviarse a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Funding, AI, Communications, and Platform Disclosure — v1.2 (Effective 2026-12-25)
// ---------------------------------------------------------------------------

export const FUNDING_AI_DISCLOSURE: LegalDocument = {
  title: "Funding, AI, Communications, and Platform Disclosure",
  effectiveDate: "December 25, 2026",
  preamble:
    "Qualified Commercial LLC, formed in New Jersey. Mailing address: 275 Huyler St, Hackensack, NJ 07606. Contact: support@qualifiedcommercial.com. Version 1.2. This disclosure explains important limitations and consents related to funding projections, AI underwriting support, internal file audits, lender package submission, communications, e-signatures, payment authorization, advertising, data security, downtime and post-closing servicing.",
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
  title: "Funding, AI, Communications, and Platform Disclosure",
  effectiveDate: "25 de diciembre de 2026",
  preamble:
    "Qualified Commercial LLC, formada en Nueva Jersey. Dirección postal: 275 Huyler St, Hackensack, NJ 07606. Contacto: support@qualifiedcommercial.com. Versión 1.2. Esta divulgación explica limitaciones y consentimientos importantes relacionados con proyecciones de financiamiento, apoyo de suscripción con IA, auditorías internas de expedientes, envío de paquetes para prestamistas, comunicaciones, firmas electrónicas, autorización de pago, publicidad, seguridad de datos, interrupciones y servicio posterior al cierre.",
  sections: [
    {
      heading: "1. CalificadoComercial Es una plataforma de flujo de trabajo de tecnología y financiación",
      paragraphs: [
        "CalificadoCommercial ayuda a los usuarios a recopilar información, organizar documentos, preparar archivos de financiación, obtener autorizaciones, gestionar comunicaciones y enviar paquetes validados a determinadas empresas de préstamos de terceros o socios de financiación. A menos que un acuerdo escrito aparte diga lo contrario, LLC comercial calificado no proporciona el préstamo final, servicio el préstamo después del cierre, aprobación de garantía, cierre de garantía, cierre de tarifas de garantía, o actuar como soporte de cliente post cierre para el prestamista o servicio.",
      ],
    },
    {
      heading: "2. AI Underwriter and AI Pipeline Disclosure",
      paragraphs: [
        "CalificadoCommercial utiliza herramientas de subescritura y flujo de trabajo asistidas por AI. La AI puede revisar documentos cargados, identificar elementos perdidos, resumir archivos, generar observaciones internas, estimar escenarios, ayudar con las comunicaciones, y ayudar a los realistas/brokers/agentes a gestionar tareas de tubería delegadas. AI puede cometer errores. AI puede producir resultados inexactos, incompletos, retrasados, inconsistentes, obsoletos o no compatibles.",
        "Los productos generados por la IA no son decisiones definitivas de subescritura, decisiones definitivas del prestamista, asesoramiento jurídico, asesoramiento fiscal, evaluaciones, valoraciones, aprobaciones crediticias, compromisos de préstamos, candados de tarifas o garantías. Los usuarios humanos, los usuarios profesionales y los prestamistas deben revisar y validar la información antes de utilizarla para la escritura real, las comunicaciones, la autorización de pago, las solicitudes de firma, la presentación del prestamista o las decisiones empresariales.",
      ],
    },
    {
      heading: "3. Auditoría de archivos internos y distinción de tiradas de crédito duro",
      paragraphs: [
        "CalificadoCommercial puede realizar una auditoría interna de archivos utilizando información suministrada por el usuario, agente, agente, prestatario, garante o representante autorizado. Esta auditoría interna puede evaluar la integridad de los documentos, el ajuste de los fondos, la información sobre la propiedad, la información financiera, la información relacionada con el crédito suministrada por los usuarios, y la disposición potencial del pago del embalaje. Una auditoría interna por sí sola no crea necesariamente una investigación de crédito difícil.",
        "Una tirada de crédito duro requiere una autorización separada. Si un usuario autoriza una tirada dura, el usuario autoriza a QualifiedCommercial, su proveedor de crédito/reportación, socios de préstamos seleccionados, socios de financiación, procesadores, subscriptores y proveedores de servicios conexos para obtener informes de consumo, informes de crédito y información de crédito correspondiente para una financiación permisible, subescritura, procesamiento, colocación, servicio o propósito relacionado. Una investigación de crédito dura puede aparecer en el informe de crédito del usuario y puede afectar la puntuación de crédito del usuario.",
      ],
    },
    {
      heading: "4. Presentación del paquete de prestamistas y subescritura de terceros",
      paragraphs: [
        "Cuando un archivo es validado y listo para la escritura real, QualifiedCommercial puede empujar o transmitir el paquete de préstamos, documentos, datos e información relacionada con determinadas empresas de préstamos de terceros, socios de financiación, procesadores, subscriptores, proveedores de crédito/reportación, y proveedores de servicios. Ninguna parte no relacionada recibe la información para fines independientes de comercialización o venta de plomo. La información se comparte para el flujo de trabajo de financiación, subescritura, procesamiento, servicio, cumplimiento, seguridad o fines legalmente requeridos descritos en la Política de Privacidad.",
        "La compañía de préstamos, socio de financiación, inversor, subscriptor o servicior puede imponer requisitos adicionales, solicitar documentos adicionales, ajustar términos, disminuir el archivo, modificar condiciones o tomar decisiones finales de forma independiente. CalificadoCommercial no controla cada requisito del prestamista o resultado post-submission.",
      ],
    },
    {
      heading: "5. Proyecciones de préstamos, términos y riesgo de mercado",
      paragraphs: [
        "No todas las proyecciones de préstamos, escenarios, HUDs estimados, cantidades de pago, términos de subescritura interna, hallazgos de IA, indicadores de precalificación, o plazos de prestamista esperados cerca como se proyecta. Los resultados pueden cambiar debido a cambios de mercado, cambios de tarifas, superposiciones de prestamistas, información crediticia, valoración de propiedades, resultados de evaluación, problemas de títulos, problemas de seguros, retraso en el préstamo, retraso en el documento, retraso en el registro de tarifas, tiempo de procesamiento de terceros, condiciones de prestamista, requisitos de servicio u otros factores.",
        "Los usuarios no deben basarse en proyecciones preliminares como garantía de rentabilidad, asequibilidad, aprobación, tasa, cantidad de financiación, fecha de cierre o aceptación definitiva del prestamista.",
      ],
    },
    {
      heading: "6. Realtor, Broker y Responsabilidad del Agente",
      paragraphs: [
        "Realtors, brokers, agents, and professional users are responsible for supervising the AI pipeline, reviewing delegated tasks, maintaining proper authority from their clients, obtaining client consents, verifying documents, check communications before send, and ensuring that their use of QualifiedCommercial cumple con profesionales, publicitarios, inmobiliarios, préstamos, privacidad y obligaciones de protección del consumidor.",
        "CalificadoCommercial no venderá pistas cargadas de realtor o contactos de clientes y no intentará hacer negocios con esos clientes fuera de la relación proporcionada por el agente, corredor o agente, excepto cuando el cliente se ponga en contacto independiente CalificadoCommercial, se proporciona una autorización separada, la relación ya no es aplicable, o la ley requiere acción. CalificadoCommercial puede comunicarse con esos clientes según sea necesario para completar tareas de archivo autorizadas, firmas, solicitudes de documentos, mensajes de flujo de trabajo AI y procesamiento de paquetes de prestamista.",
      ],
    },
    {
      heading: "7. Consentimiento de comunicaciones y SMS de Atención al Cliente",
      paragraphs: [
        "Crear una cuenta, aceptar una invitación, proporcionar un número de teléfono, iniciar o participar en un expediente, o usar la plataforma autoriza las comunicaciones relacionadas con la cuenta por correo electrónico, mensajes dentro de la aplicación y canales similares que no sean SMS, según lo permita la ley. Ninguna de esas acciones, por sí sola, inscribe a un usuario en mensajes SMS/de texto.",
        "El Programa SMS de Atención al Cliente de Qualified Commercial envía confirmaciones y recordatorios de citas, enlaces seguros de acceso y verificación, solicitudes de conexión bancaria, documentos y firmas, avisos de elementos faltantes, actualizaciones del expediente y del paquete para el prestamista, alertas de seguridad y respuestas de soporte. Enviamos estos mensajes únicamente después de que el propietario del número otorgue un consentimiento afirmativo y separado mediante un control de SMS de Atención al Cliente sin marcar. Los mensajes promocionales requieren otro control de consentimiento de mercadotecnia sin marcar.",
        "El consentimiento SMS es opcional y no es condición de compra, solicitud o recepción de financiamiento, ni del uso de la plataforma. La frecuencia varía según la actividad de la cuenta y del expediente. Pueden aplicarse tarifas de mensajes y datos. Responda STOP para cancelar y HELP para obtener ayuda, o escriba a support@qualifiedcommercial.com. Los mensajes pueden ser entregados por Twilio, AWS End User Messaging u otro proveedor que actúa únicamente en nuestro nombre. Cancelar los mensajes no cierra un expediente; las comunicaciones necesarias continúan por correo electrónico.",
        "Ninguna información móvil, número de teléfono, dato de suscripción SMS o consentimiento SMS se vende, alquila o comparte con terceros o afiliados para sus propios fines de mercadotecnia o promoción. La información móvil se divulga únicamente a proveedores que entregan y apoyan el programa de mensajería, y solo para ese propósito operativo.",
      ],
    },
    {
      heading: "8. Aplicaciones móviles y notificaciones de empuje",
      paragraphs: [
        "La aplicación móvil puede enviar notificaciones de presión sobre la actividad de la cuenta, actualizaciones de archivos, tareas de IA, documentos desaparecidos, solicitudes de firma, estado de presentación de prestamistas, alertas de seguridad y avisos de servicio. Las notificaciones de empuje pueden gestionarse a través de ajustes de dispositivo o aplicación. Las notificaciones de empuje pueden afectar la capacidad del usuario para recibir actualizaciones oportunas.",
      ],
    },
    {
      heading: "9. E-Signatures and Electronic Records",
      paragraphs: [
        "CalificadoComercial puede presentar autorizaciones, revelaciones, consentimientos, formularios de pago, autorizaciones de tiradas de crédito, autorizaciones de paquetes de prestamistas y otros registros electrónicamente. Al firmar electrónicamente o hacer clic para aceptar, el usuario acepta que las firmas electrónicas, las casillas de verificación, los nombres escritos, las firmas dibujadas, las acciones de clic a firma, las confirmaciones de OTP y acciones similares pueden ser jurídicamente vinculantes y pueden utilizarse para documentar el consentimiento.",
        "La plataforma puede capturar identidad de firmante, correo electrónico, teléfono, dirección IP, dispositivo/browser, timetamp, versión de documento, texto de consentimiento, pista de auditoría y PDF final o certificado. Los usuarios pueden solicitar una copia de papel o retirar el consentimiento electrónico poniéndose en contacto con QualifiedCommercial, pero la retirada puede retrasar o prevenir la terminación del archivo.",
      ],
    },
    {
      heading: "10. Autorización de tarjetas de pago y crédito",
      paragraphs: [
        "Si un usuario autoriza una tarjeta de crédito o un método de pago, el usuario autoriza la carga o el pago según la cantidad, el propósito, el tiempo y los términos mostrados en la pantalla de autorización o autorización firmada. CalificadoCommercial debe utilizar procesamiento de pago tokenizado o alojado cuando sea posible. CalificadoCommercial no almacena intencionalmente códigos CVV/CVC y no debe almacenar números completos de tarjetas en su base de datos o PDF firmados. Los registros de pagos pueden mostrar la marca de tarjetas, los últimos cuatro dígitos, el mes de caducidad/año, el ID de ficha/referencia, la cantidad autorizada, el propósito, el horario y el registro de auditoría.",
      ],
    },
    {
      heading: "11. Privacidad, publicidad y retargeting",
      paragraphs: [
        "CalificadoCommercial no vende información de prestatario, pistas cargadas de realtor, o información de contacto del cliente por dinero. CalificadoCommercial puede utilizar Meta/Facebook, Google Ads, cookies, píxeles, SDKs y herramientas similares para análisis, retargeting, medición de conversión y publicidad. Los anuncios de retargeting pueden aparecer en la alimentación del usuario u otras colocaciones digitales. Algunas leyes pueden clasificar ciertas actividades de retargeting o análisis como publicidad específica o compartir, incluso cuando la información no se vende por dinero. Los usuarios pueden revisar las opciones en la Política de Privacidad.",
      ],
    },
    {
      heading: "12. Seguridad, cifrado y tiempo de inactividad",
      paragraphs: [
        "CalificadoCommercial utiliza controles de cifrado y seguridad diseñados para proteger datos. Sin embargo, ningún sistema es perfectamente seguro. La plataforma puede estar indisponible, retrasada, degradada o interrumpida debido a los outages AWS, los outages de proveedores externos, problemas de transportista móvil, fallos de Internet, mantenimiento, eventos de seguridad, defectos de software u otras causas. CalificadoCommercial no es responsable de las decisiones del prestamista, el soporte de servicio posterior al cierre, o los outages externos fuera de su control.",
      ],
    },
    {
      heading: "13. No Post-Loan Servicing Support",
      paragraphs: [
        "Una vez que un préstamo cierra o se transfiere a una empresa de préstamos, un proveedor, un socio de financiación, o un tercero, servicios postales, procesamiento de pagos, preguntas de garantía bloqueadas, declaraciones de pago, disputas de servicio, solicitudes de modificación y soporte al cliente prestamista son manejados por el prestamista, el proveedor o el tercero aplicable. CalificadoCommercial no representa que sea el departamento de atención al cliente del prestamista a menos que un acuerdo de servicio por escrito aparte lo diga expresamente.",
      ],
    },
    {
      heading: "14. Contacto",
      paragraphs: [
        "Las preguntas sobre esta divulgación pueden enviarse a Qualified Commercial LLC, 275 Huyler St, Hackensack, NJ 07606, email: support@qualifiedcommercial.com.",
      ],
    },
  ],
};
