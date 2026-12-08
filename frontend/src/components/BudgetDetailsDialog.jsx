import { useMemo } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { brl } from "../utils";
import { selectBudgetTransactions, summarizeBudgetTransactions } from "../budgetDetails";

export default function BudgetDetailsDialog({ budget, items, monthLabel, loading, error, onClose }) {
  const rows = useMemo(() => selectBudgetTransactions(items, budget), [items, budget]);
  const totals = useMemo(() => summarizeBudgetTransactions(rows), [rows]);
  const remaining = Number(budget?.remaining ?? 0);

  return (
    <Dialog open={Boolean(budget)} onClose={onClose} fullWidth maxWidth="md" aria-labelledby="budget-details-title">
      <DialogTitle id="budget-details-title">
        {budget?.category.name}
        <Typography component="span" variant="body2" color="text.secondary" display="block">
          {monthLabel} de {budget?.year}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        {loading ? (
          <Stack alignItems="center" spacing={1} sx={{ py: 4 }} role="status">
            <CircularProgress size={30} />
            <Typography>Atualizando detalhamento…</Typography>
          </Stack>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : budget && (
          <Stack spacing={2}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" }, gap: 2 }}>
              {[
                ["Valor orçado", brl(budget.planned ?? budget.amount)],
                ["Valor consumido", brl(budget.actual)],
                [remaining < 0 ? "Excedido" : "Restante", brl(Math.abs(remaining))],
              ].map(([label, value]) => (
                <Box key={label}>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                  <Typography variant="h6" color={label === "Excedido" ? "error.main" : "text.primary"}>
                    {value}
                  </Typography>
                </Box>
              ))}
            </Box>

            {rows.length ? (
              <TableContainer sx={{ maxHeight: 360 }} tabIndex={0} aria-label="Transações do orçamento">
                <Table size="small" stickyHeader sx={{ minWidth: 560 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Data</TableCell>
                      <TableCell>Evento</TableCell>
                      <TableCell>Banco</TableCell>
                      <TableCell>Forma de pagamento</TableCell>
                      <TableCell align="right">Valor</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell sx={{ whiteSpace: "nowrap" }}>{row.day}</TableCell>
                        <TableCell>{row.event}</TableCell>
                        <TableCell>{row.bank || "—"}</TableCell>
                        <TableCell>{row.payment || "—"}</TableCell>
                        <TableCell align="right" sx={{ color: row.value < 0 ? "error.main" : "success.main", whiteSpace: "nowrap" }}>
                          {row.value > 0 ? "+" : ""}{brl(row.value)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Alert severity="info">Nenhuma transação compõe o consumo deste orçamento neste período.</Alert>
            )}

            <Typography variant="body2" color="text.secondary">
              {totals.count} {totals.count === 1 ? "transação" : "transações"} · Despesas {brl(totals.expenses)} · Entradas compensatórias {brl(totals.reimbursements)}
            </Typography>
            <Typography variant="subtitle1" fontWeight={700}>
              Total líquido consumido: {brl(totals.actual)}
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
}
