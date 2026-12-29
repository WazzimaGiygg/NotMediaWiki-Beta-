export async function acceptCallHelperFallback(
  pc: RTCPeerConnection | null,
  offerSdp?: string
): Promise<string | null> {
  if (!pc || !offerSdp) return null;
  try {
    await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: offerSdp }));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    return answer.sdp || null;
  } catch {
    return null;
  }
}
