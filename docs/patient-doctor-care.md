# Patient and doctor care workflows

## Configuration

- The server listens on port `1200` by default; set `PORT_NUMBER` to override it.
- Set `LIVE_DATABASE_URL` or `DATABASE_URL`; the server connects to MongoDB before listening and fails startup if the connection fails.
- Set `GOOGLE_CLIENT_ID` to the OAuth client ID used by the web or mobile client; multiple IDs may be comma-separated.
- Set `CORS_ORIGINS` to a comma-separated list of trusted frontend origins. It defaults to `https://clodocs.com`.
- HTTP and Socket.IO requests from localhost development origins are also allowed.
- Keep `PATIENT_ACCESS_SECRET_KEY` and `ACCESS_TOKEN_SECRET_KEY` configured for the existing patient and doctor token flows.

Google registration and login accept a Google ID token in `idToken` (or `credential`) and verify it against Google's token-info endpoint. Use separate role routes:

- `POST /api/v1/clodocs/patient/google-register`
- `POST /api/v1/clodocs/patient/google-login`
- `POST /api/v1/clodocs/doctor/google-register`
- `POST /api/v1/clodocs/doctor/google-login`

Google registration creates a patient EMR and zero-balance wallet. New doctors remain unapproved until the normal approval process marks their account approved.

## Appointments and availability

- Doctors configure recurring availability at `POST /api/v1/clodocs/appointment/update-availability/doctor`. Each `daysAndTimeOfConsultation` entry includes `day`, ISO `open` and `close` timestamps, and `slotDuration` (15, 30, 45, or 60 minutes).
- Patients book with `POST /api/v1/clodocs/appointment/book-appointment`. Send a future ISO `date`, `doctorId`, and a `paymentMethod` of `BALANCE` or `CARD`, plus the existing booking details.
- Patients can list upcoming, cancelled, completed, and missed appointments under `/api/v1/clodocs/appointment/patient-appointments/`. Doctors can list their own upcoming, cancelled, and completed appointments under `/api/v1/clodocs/appointment/doctors-appointments/`.
- A patient cancels at `POST /api/v1/clodocs/appointment/cancel-appointment/patient`; a doctor cancels at `POST /api/v1/clodocs/appointment/cancel-appointment/doctor`. Doctors can reschedule directly at `/api/v1/clodocs/appointment/reschedule-appointment/doctor`; patient-requested reschedules are managed under `/api/v1/clodocs/reschedule/`.

Booking and rescheduling require a configured available slot and reject overlapping appointments. The appointment stores the slot duration used at booking, so later availability changes do not change that appointment's chat duration.

## EMR and patient consent

Send the existing patient or doctor bearer token on protected HTTP routes.

- Patients: `GET /api/v1/clodocs/emr/my-emr`, `PUT /api/v1/clodocs/emr/update-emr`, and `POST /api/v1/clodocs/emr/my-emr/medical-history`.
- Doctors request consent: `POST /api/v1/clodocs/emr/doctor/access-requests` with `patientID` or `patientClodocsID`. The doctor must have an appointment with that patient.
- Patients review requests: `GET /api/v1/clodocs/emr/access-requests`.
- Patients grant, deny, or revoke access: `PATCH /api/v1/clodocs/emr/access-requests/:requestID` with `{ "action": "grant" | "deny" | "revoke" }`.
- Doctors with a grant read the record at `GET /api/v1/clodocs/emr/doctor/patients/:patientID` and append clinician-authored history at `POST /api/v1/clodocs/emr/doctor/patients/:patientID/medical-history`.

Patient edits are limited to their demographic/contact, allergy, emergency-contact, insurance, and patient-reported history fields. Doctor edits append to clinical history; they do not replace the patient's existing record. EMR access and updates are audited.

Doctors can retrieve patients associated with their own appointments from `GET /api/v1/clodocs/patient/patients`.

## Appointment chat

The Socket.IO server is served on the same origin and port as the HTTP API. Authenticate with the role's existing access token:

```js
const socket = io(API_URL, { auth: { token: accessToken } });
```

At or before the scheduled appointment, watch for the room:

```js
socket.emit("appointment:watch", { appointmentID }, (result) => {
  // result.available is true if the room is open now.
  // Otherwise the server emits appointment:chat_available at the start time.
});
```

The server checks that the socket belongs to the patient or doctor on that appointment. The chat opens at the scheduled start, remains open for the booked slot duration, and rejects messages outside that window. Use:

- `appointment:message` with `{ appointmentID, content }` to send a message.
- `appointment:message` can also contain `messageType: "image" | "voice"`,
  Cloudinary `mediaURL`/`mediaPublicID`/`mediaMimeType`, `durationMs` for voice,
  and `replyToMessageID` to reply to a message in that appointment.
- `appointment:message` to receive persisted messages from either participant.
- `appointment:typing` with `{ appointmentID, isTyping }` for transient typing
  start/stop signals.
- `appointment:leave` with `{ appointmentID }` to leave the room.

Message history is available from `GET /api/v1/clodocs/chat/appointments/:appointmentID/messages` with the same bearer token. A `?after=<ISO date-time>` cursor can be used to fetch newer messages.

Upload one image or voice recording with multipart field `file` to
`POST /api/v1/clodocs/chat/appointments/:appointmentID/media`. The authenticated
appointment participant may upload JPEG, PNG, or WebP images and supported audio
recordings up to 15 MB while the chat is open. Media is stored as authenticated
Cloudinary assets; the API returns a signed delivery URL for the chat message.
Do not upload medical media directly from the client to a public Cloudinary
folder.

Doctors request EMR consent through `POST /api/v1/clodocs/emr/doctor/access-requests`
using `patientClodocsID` and `appointmentID`. Patients can review and respond
through `GET /api/v1/clodocs/emr/access-requests` and
`PATCH /api/v1/clodocs/emr/access-requests/:requestID` with
`{ "action": "grant" | "deny" }`. Appointment participants also receive
`appointment:record_access` when consent status changes, allowing the patient
to approve or decline from the chat.

The built-in Socket.IO adapter is single-process. Deployments with multiple backend instances must configure a shared Socket.IO adapter so participants connected to different instances can exchange messages.
