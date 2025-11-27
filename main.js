const firebaseConfig = {
  apiKey: "AIzaSyBOR7ZacN45zaobwexD6Fip8Z50y9WQIy8",
  authDomain: "nw-linetalk-2026.firebaseapp.com",
  projectId: "nw-linetalk-2026",
  storageBucket: "nw-linetalk-2026.firebasestorage.app",
  messagingSenderId: "791812555910",
  appId: "1:791812555910:web:32f6d275f0c4f7b98f7d07",
  measurementId: "G-XXC7XGEGD2"
}

firebase.initializeApp(firebaseConfig)
const db = firebase.firestore()

const urlParams = new URLSearchParams(location.search)
const turnUrl = urlParams.get("turnUrl")
const turnUser = urlParams.get("turnUser")
const turnPass = urlParams.get("turnPass")
const iceServers = [{ urls: ["stun:stun.l.google.com:19302"] }]
if (turnUrl && turnUser && turnPass) {
  iceServers.push({ urls: [turnUrl], username: turnUser, credential: turnPass })
}
const servers = { iceServers }

const callIdInput = document.getElementById("callId")
const generateIdBtn = document.getElementById("generateId")
const copyIdBtn = document.getElementById("copyId")
const startCallBtn = document.getElementById("startCall")
const answerCallBtn = document.getElementById("answerCall")
const hangupBtn = document.getElementById("hangup")
const idPreview = document.getElementById("idPreview")
const localAudio = document.getElementById("localAudio")
const remoteAudio = document.getElementById("remoteAudio")

let pc
let localStream
let remoteStream
let currentCallDoc
let unsubscribeOffer
let unsubscribeAnswer
let unsubscribeCallerCandidates
let unsubscribeCalleeCandidates

const randomId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, "0")).join("")

const setId = id => { callIdInput.value = id; idPreview.textContent = location.origin + location.pathname + "?id=" + id }

const initMedia = async () => {
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true })
  remoteStream = new MediaStream()
  localAudio.srcObject = localStream
  remoteAudio.srcObject = remoteStream
}

const createPeer = () => {
  pc = new RTCPeerConnection(servers)
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream))
  pc.ontrack = e => e.streams[0].getAudioTracks().forEach(t => remoteStream.addTrack(t))
}

const detachListeners = () => {
  if (unsubscribeOffer) unsubscribeOffer()
  if (unsubscribeAnswer) unsubscribeAnswer()
  if (unsubscribeCallerCandidates) unsubscribeCallerCandidates()
  if (unsubscribeCalleeCandidates) unsubscribeCalleeCandidates()
}

const safeClose = async () => {
  try { detachListeners() } catch {}
  try { pc && pc.close() } catch {}
  try { localStream && localStream.getTracks().forEach(t => t.stop()) } catch {}
  pc = undefined
  localStream = undefined
  remoteStream = undefined
  currentCallDoc = undefined
}

generateIdBtn.onclick = () => setId(randomId())
copyIdBtn.onclick = async () => { if (!callIdInput.value) return; await navigator.clipboard.writeText(callIdInput.value) }

startCallBtn.onclick = async () => {
  await initMedia()
  createPeer()
  const callId = callIdInput.value || randomId()
  setId(callId)
  const callDoc = db.collection("calls").doc(callId)
  const offerCandidates = callDoc.collection("offerCandidates")
  const answerCandidates = callDoc.collection("answerCandidates")
  currentCallDoc = callDoc
  pc.onicecandidate = e => { if (e.candidate) offerCandidates.add(e.candidate.toJSON()) }
  const offer = await pc.createOffer({ offerToReceiveAudio: true })
  await pc.setLocalDescription(offer)
  await callDoc.set({ offer })
  unsubscribeAnswer = callDoc.onSnapshot(async s => {
    const data = s.data()
    if (!pc.currentRemoteDescription && data && data.answer) await pc.setRemoteDescription(new RTCSessionDescription(data.answer))
  })
  unsubscribeCalleeCandidates = answerCandidates.onSnapshot(s => s.docChanges().forEach(c => { if (c.type === "added") pc.addIceCandidate(new RTCIceCandidate(c.doc.data())) }))
}

answerCallBtn.onclick = async () => {
  const callId = callIdInput.value
  if (!callId) return
  await initMedia()
  createPeer()
  const callDoc = db.collection("calls").doc(callId)
  const offerCandidates = callDoc.collection("offerCandidates")
  const answerCandidates = callDoc.collection("answerCandidates")
  currentCallDoc = callDoc
  pc.onicecandidate = e => { if (e.candidate) answerCandidates.add(e.candidate.toJSON()) }
  const callData = (await callDoc.get()).data()
  if (!callData || !callData.offer) return
  await pc.setRemoteDescription(new RTCSessionDescription(callData.offer))
  const answer = await pc.createAnswer()
  await pc.setLocalDescription(answer)
  await callDoc.update({ answer })
  unsubscribeCallerCandidates = offerCandidates.onSnapshot(s => s.docChanges().forEach(c => { if (c.type === "added") pc.addIceCandidate(new RTCIceCandidate(c.doc.data())) }))
}

hangupBtn.onclick = async () => {
  const callId = callIdInput.value
  await safeClose()
  if (!callId) return
  const callDoc = db.collection("calls").doc(callId)
  const offerCandidates = await callDoc.collection("offerCandidates").get()
  const answerCandidates = await callDoc.collection("answerCandidates").get()
  const batch = db.batch()
  offerCandidates.forEach(d => batch.delete(d.ref))
  answerCandidates.forEach(d => batch.delete(d.ref))
  batch.delete(callDoc)
  await batch.commit()
}

const params = new URLSearchParams(location.search)
const presetId = params.get("id")
if (presetId) setId(presetId)
