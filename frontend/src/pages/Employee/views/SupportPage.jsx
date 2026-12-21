import { useState } from "react";
import {
  Badge, Box, Button, Chip, List, ListItemButton, Paper, Stack, Tab, Tabs, Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import SupportAgentRounded from "@mui/icons-material/SupportAgentRounded";
import { useSupportTickets } from "../../../api/support.api.js";
import { useMe } from "../../../api/users.api.js";
import NewTicketForm from "../components/NewTicketForm.jsx";
import TicketChat from "../components/TicketChat.jsx";
import { STATUS_META, categoryLabel, formatDateTime } from "../components/supportMeta.js";

export default function SupportPage() {
  const { data: me } = useMe();
  const role = me?.role;
  const isAdmin = ["org_admin", "organization_admin", "admin"].includes(role);
  const isEmployee = role === "employee";

  const [tab, setTab] = useState("mine");
  const [selectedId, setSelectedId] = useState(null);
  const [composing, setComposing] = useState(false);

  // Employees only have their own tickets, admins only have an inbox, managers have both
  const view = isAdmin ? "inbox" : isEmployee ? "mine" : tab;
  const { data: tickets = [], isLoading } = useSupportTickets(view, "", Boolean(me));
  const { data: teamInbox = [] } = useSupportTickets(
    "inbox",
    "",
    Boolean(me) && !isEmployee,
  );
  const unreadTeamTicketCount = teamInbox.filter((ticket) => ticket.staffUnread).length;
  const showDetail = composing || Boolean(selectedId);

  const open = (id) => {
    setComposing(false);
    setSelectedId(id);
  };
  const changeTab = (_, value) => {
    setTab(value);
    setSelectedId(null);
    setComposing(false);
  };

  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      <Box>
        <Typography variant="h4" fontWeight={700} letterSpacing="-0.03em">Support</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {isAdmin
            ? "Review disputes and questions from managers and employees."
            : isEmployee
              ? "Report an issue or dispute a transaction. Your manager replies here."
              : "Your tickets go to an admin. Tickets from your team appear in the team inbox."}
        </Typography>
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", md: "360px minmax(0, 1fr)" },
          alignItems: "start",
        }}
      >
        {/* Ticket list */}
        <Paper
          sx={{
            borderRadius: 3,
            overflow: "hidden",
            display: { xs: showDetail ? "none" : "block", md: "block" },
          }}
        >
          <Box sx={{ p: 1.5, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="subtitle1" fontWeight={700}>
              {view === "inbox" ? "Team inbox" : "My tickets"}
            </Typography>
            {!isAdmin && (
              <Button
                size="small"
                variant="contained"
                startIcon={<AddRounded />}
                onClick={() => {
                  setSelectedId(null);
                  setComposing(true);
                }}
              >
                New ticket
              </Button>
            )}
          </Box>

          {!isAdmin && !isEmployee && (
            <Tabs value={tab} onChange={changeTab} variant="fullWidth">
              <Tab value="mine" label="My tickets" />
              <Tab
                value="inbox"
                label={
                  <Badge badgeContent={unreadTeamTicketCount} color="error" max={99}>
                    <Box component="span" sx={{ mr: 1.5 }}>Team inbox</Box>
                  </Badge>
                }
              />
            </Tabs>
          )}

          <List disablePadding sx={{ maxHeight: "calc(100vh - 300px)", overflowY: "auto" }}>
            {isLoading && (
              <Typography color="text.secondary" sx={{ p: 2 }}>Loading…</Typography>
            )}
            {!isLoading && tickets.length === 0 && (
              <Box sx={{ p: 3, textAlign: "center" }}>
                <SupportAgentRounded color="disabled" />
                <Typography color="text.secondary" variant="body2">
                  {view === "inbox" ? "No tickets to answer." : "No tickets yet."}
                </Typography>
              </Box>
            )}
            {tickets.map((ticket) => {
              const unread = view === "mine" ? ticket.userUnread : ticket.staffUnread;
              const meta = STATUS_META[ticket.status];
              return (
                <ListItemButton
                  key={ticket.id}
                  selected={selectedId === ticket.id}
                  onClick={() => open(ticket.id)}
                  sx={{ display: "block", borderTop: 1, borderColor: "divider", py: 1.25 }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                    <Typography variant="body2" fontWeight={unread ? 800 : 600} noWrap>
                      {ticket.subject}
                    </Typography>
                    {unread && <Badge color="primary" variant="dot" />}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block" noWrap>
                    {ticket.reference} · {categoryLabel(ticket.category)}
                    {view === "inbox" ? ` · ${ticket.user.name}` : ""}
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                    <Chip size="small" color={meta.color} label={meta.label} />
                    <Typography variant="caption" color="text.secondary">
                      {formatDateTime(ticket.updatedAt)}
                    </Typography>
                  </Stack>
                </ListItemButton>
              );
            })}
          </List>
        </Paper>

        {/* Detail */}
        <Box sx={{ display: { xs: showDetail ? "block" : "none", md: "block" } }}>
          {composing ? (
            <NewTicketForm
              onCreated={open}
              onCancel={() => setComposing(false)}
            />
          ) : selectedId ? (
            <TicketChat ticketId={selectedId} onBack={() => setSelectedId(null)} />
          ) : (
            <Paper sx={{ p: 5, textAlign: "center", borderRadius: 3 }}>
              <SupportAgentRounded color="primary" sx={{ fontSize: 40 }} />
              <Typography variant="h6" fontWeight={700} sx={{ mt: 1 }}>
                Select a ticket
              </Typography>
              <Typography color="text.secondary">
                {isAdmin
                  ? "Pick a ticket from the inbox to read and reply."
                  : "Pick a ticket to see the conversation, or open a new one."}
              </Typography>
            </Paper>
          )}
        </Box>
      </Box>
    </Box>
  );
}