import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Paper, Stack, TextField, Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import {
  useSupportTicket,
  useSendTicketMessage,
  useSetTicketStatus,
} from "../../../api/support.api.js";
import { useMe } from "../../../api/users.api.js";
import { STATUS_META, categoryLabel, formatDateTime } from "./supportMeta.js";

export default function TicketChat({ ticketId, onBack }) {
  const { data, isLoading, isError, error } = useSupportTicket(ticketId);
  const { data: me } = useMe();
  const send = useSendTicketMessage();
  const setStatus = useSetTicketStatus();
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [pendingStatus, setPendingStatus] = useState(null); // RESOLVED / REJECTED waiting for a note
  const [note, setNote] = useState("");
  const endRef = useRef(null);

  const messageCount = data?.ticket.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messageCount, ticketId]);

  if (isLoading) return <Typography color="text.secondary">Loading ticket…</Typography>;
  if (isError) {
    return (
      <Alert severity="error">
        {error?.response?.data?.message || error?.message}
      </Alert>
    );
  }

  const { ticket, permissions } = data;
  const statusMeta = STATUS_META[ticket.status];
  const isClosed = ticket.status === "RESOLVED" || ticket.status === "REJECTED";
  const isCreator = me?.id === ticket.userId;

  const submit = () => {
    if (!text.trim() && !file) return;
    const body = new FormData();
    body.append("message", text);
    if (file) body.append("file", file);
    send.mutate(
      { id: ticketId, body },
      {
        onSuccess: () => {
          setText("");
          setFile(null);
        },
      },
    );
  };

  const confirmStatus = () => {
    setStatus.mutate(
      { id: ticketId, status: pendingStatus, note },
      {
        onSuccess: () => {
          setPendingStatus(null);
          setNote("");
        },
      },
    );
  };

  return (
    <Paper
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 170px)",
        minHeight: 480,
        borderRadius: 3,
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <IconButton
            size="small"
            onClick={onBack}
            sx={{ display: { xs: "inline-flex", md: "none" }, mt: 0.25 }}
          >
            <ArrowBackRounded fontSize="small" />
          </IconButton>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
              {ticket.subject}
            </Typography>
            <Typography variant="caption" color="text.secondary" display="block">
              {ticket.reference} · opened {formatDateTime(ticket.createdAt)}
              {!isCreator && ` · by ${ticket.user.name}${ticket.user.department ? ` (${ticket.user.department.name})` : ""}`}
            </Typography>
            {ticket.txnReference && (
              <Typography variant="caption" color="text.secondary" display="block">
                Transaction: {ticket.txnReference}
              </Typography>
            )}
          </Box>
          <Stack spacing={0.5} alignItems="flex-end">
            <Chip size="small" color={statusMeta.color} label={statusMeta.label} />
            <Chip size="small" variant="outlined" label={categoryLabel(ticket.category)} />
          </Stack>
        </Stack>

        {permissions.canChangeStatus && (
          <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
            {!isClosed && ticket.status !== "IN_REVIEW" && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => setStatus.mutate({ id: ticketId, status: "IN_REVIEW" })}
              >
                Mark in review
              </Button>
            )}
            {!isClosed && (
              <>
                <Button size="small" color="success" variant="contained" onClick={() => setPendingStatus("RESOLVED")}>
                  Resolve
                </Button>
                <Button size="small" color="error" variant="outlined" onClick={() => setPendingStatus("REJECTED")}>
                  Reject
                </Button>
              </>
            )}
            {isClosed && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => setStatus.mutate({ id: ticketId, status: "IN_REVIEW" })}
              >
                Reopen
              </Button>
            )}
          </Stack>
        )}
        {setStatus.isError && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {setStatus.error?.response?.data?.message || setStatus.error?.message}
          </Alert>
        )}
      </Box>

      {/* Messages */}
      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          p: 2,
          display: "flex",
          flexDirection: "column",
          gap: 1.25,
          bgcolor: "background.default",
        }}
      >
        {ticket.messages.map((message) => {
          if (message.isSystem) {
            return (
              <Box key={message.id} sx={{ alignSelf: "center", maxWidth: "90%", textAlign: "center" }}>
                <Chip
                  size="small"
                  variant="outlined"
                  label={message.body}
                  sx={{ height: "auto", py: 0.5, "& .MuiChip-label": { whiteSpace: "normal" } }}
                />
                <Typography variant="caption" color="text.secondary" display="block">
                  {formatDateTime(message.createdAt)}
                </Typography>
              </Box>
            );
          }
          const mine = message.sender.id === me?.id;
          const isStaff = message.sender.id !== ticket.userId;
          return (
            <Box key={message.id} sx={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "80%" }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", textAlign: mine ? "right" : "left", mb: 0.25 }}
              >
                {mine ? "You" : message.sender.name}
                {isStaff && !mine ? " · Support" : ""}
              </Typography>
              <Box
                sx={(theme) => ({
                  px: 1.75,
                  py: 1.1,
                  borderRadius: 2.5,
                  borderTopRightRadius: mine ? 4 : undefined,
                  borderTopLeftRadius: mine ? undefined : 4,
                  bgcolor: mine ? alpha(theme.palette.primary.main, 0.14) : "background.paper",
                  border: 1,
                  borderColor: mine ? alpha(theme.palette.primary.main, 0.3) : "divider",
                })}
              >
                {message.body && (
                  <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {message.body}
                  </Typography>
                )}
                {message.attachmentPath && (
                  <Chip
                    component="a"
                    clickable
                    href={`/api/support/attachments/${message.id}`}
                    target="_blank"
                    rel="noreferrer"
                    size="small"
                    icon={<AttachFileRounded />}
                    label={message.attachmentName}
                    sx={{ mt: message.body ? 0.75 : 0 }}
                  />
                )}
              </Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", textAlign: mine ? "right" : "left", mt: 0.25 }}
              >
                {formatDateTime(message.createdAt)}
              </Typography>
            </Box>
          );
        })}
        <div ref={endRef} />
      </Box>

      {/* Composer */}
      <Box sx={{ p: 1.5, borderTop: 1, borderColor: "divider" }}>
        {permissions.canReply ? (
          <>
            {send.isError && (
              <Alert severity="error" sx={{ mb: 1 }}>
                {send.error?.response?.data?.message || send.error?.message}
              </Alert>
            )}
            <Stack direction="row" spacing={1} alignItems="flex-end">
              <IconButton component="label" title="Attach PNG, JPG or PDF (5 MB max)">
                <AttachFileRounded color={file ? "primary" : "inherit"} />
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,application/pdf"
                  onChange={(event) => setFile(event.target.files[0] || null)}
                />
              </IconButton>
              <TextField
                fullWidth
                size="small"
                multiline
                maxRows={4}
                placeholder="Write a message…  (Ctrl+Enter to send)"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit();
                }}
                inputProps={{ maxLength: 2000 }}
              />
              <Button
                variant="contained"
                onClick={submit}
                disabled={send.isPending || (!text.trim() && !file)}
                endIcon={<SendRounded />}
              >
                Send
              </Button>
            </Stack>
            {file && (
              <Typography variant="caption" color="text.secondary" sx={{ ml: 6 }}>
                Attached: {file.name}
              </Typography>
            )}
          </>
        ) : (
          <Alert severity="info">
            This ticket is {statusMeta.label.toLowerCase()}. If the problem continues, open a new ticket.
          </Alert>
        )}
      </Box>

      <Dialog open={Boolean(pendingStatus)} onClose={() => setPendingStatus(null)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {pendingStatus === "RESOLVED" ? "Resolve this ticket" : "Reject this ticket"}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            sx={{ mt: 1 }}
            label="Note for the requester (optional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            inputProps={{ maxLength: 500 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingStatus(null)}>Cancel</Button>
          <Button
            variant="contained"
            color={pendingStatus === "RESOLVED" ? "success" : "error"}
            onClick={confirmStatus}
            disabled={setStatus.isPending}
          >
            Confirm
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}