import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AuthLayout } from '@/layouts/AuthLayout';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { AuthGuard } from '@/modules/auth/components/AuthGuard';
import { ProtectedRoute } from '@/modules/auth/components/ProtectedRoute';
import { ForgotPasswordPage } from '@/modules/auth/pages/ForgotPasswordPage';
import { LoginPage } from '@/modules/auth/pages/LoginPage';
import { RegisterPage } from '@/modules/auth/pages/RegisterPage';
import { ResetPasswordPage } from '@/modules/auth/pages/ResetPasswordPage';
import { DashboardPage } from '@/modules/dashboard/pages/DashboardPage';
import { PayrollPage } from '@/modules/payroll/pages/PayrollPage';
import { PayrollRunPage } from '@/modules/payroll/pages/PayrollRunPage';
import { PayslipPage } from '@/modules/payroll/pages/PayslipPage';
import { FollowUpsPage } from '@/modules/leads/pages/FollowUpsPage';
import { LeadDetailPage } from '@/modules/leads/pages/LeadDetailPage';
import { OpportunityDetailPage } from '@/modules/opportunities/pages/OpportunityDetailPage';
import { OpportunityListPage } from '@/modules/opportunities/pages/OpportunityListPage';
import { IndentDetailPage } from '@/modules/indents/pages/IndentDetailPage';
import { IndentFormPage } from '@/modules/indents/pages/IndentFormPage';
import { IndentListPage } from '@/modules/indents/pages/IndentListPage';
import { PoDetailPage } from '@/modules/procurement/pages/PoDetailPage';
import { PoCreatePage } from '@/modules/procurement/pages/PoCreatePage';
import { PoPrintPage } from '@/modules/procurement/pages/PoPrintPage';
import { PoTemplatesPage } from '@/modules/procurement/pages/PoTemplatesPage';
import { PoListPage, ProcurementPage, RfqListPage } from '@/modules/procurement/pages/ProcurementPage';
import { RfqDetailPage } from '@/modules/procurement/pages/RfqDetailPage';
import { AccountsPage } from '@/modules/receipts/pages/AccountsPage';
import { EmployeeDetailPage } from '@/modules/hr/pages/EmployeeDetailPage';
import { EmployeeFormPage } from '@/modules/hr/pages/EmployeeFormPage';
import { HrPage } from '@/modules/hr/pages/HrPage';
import { HrSetupPage } from '@/modules/hr/pages/HrSetupPage';
import { MyWorkspacePage } from '@/modules/hr/pages/MyWorkspacePage';
import { GrnDetailPage } from '@/modules/receipts/pages/GrnDetailPage';
import { GrnFormPage } from '@/modules/receipts/pages/GrnFormPage';
import { InvoiceDetailPage } from '@/modules/receipts/pages/InvoiceDetailPage';
import { InvoiceFormPage } from '@/modules/receipts/pages/InvoiceFormPage';
import { PoTrackerPage } from '@/modules/receipts/pages/PoTrackerPage';
import { StoresPage } from '@/modules/receipts/pages/StoresPage';
import { BoqPage } from '@/modules/boq/pages/BoqPage';
import { MaterialListPage } from '@/modules/materials/pages/MaterialListPage';
import { VendorDetailPage } from '@/modules/vendors/pages/VendorDetailPage';
import { VendorListPage } from '@/modules/vendors/pages/VendorListPage';
import { ProjectDetailPage } from '@/modules/projects/pages/ProjectDetailPage';
import { ProjectListPage } from '@/modules/projects/pages/ProjectListPage';
import { TenderDetailPage } from '@/modules/tenders/pages/TenderDetailPage';
import { TenderListPage } from '@/modules/tenders/pages/TenderListPage';
import { LeadFormPage } from '@/modules/leads/pages/LeadFormPage';
import { LeadListPage } from '@/modules/leads/pages/LeadListPage';
import { ReportPage } from '@/modules/reports/pages/ReportPage';
import { ReportsPage } from '@/modules/reports/pages/ReportsPage';
import { SettingsPage } from '@/modules/settings/pages/SettingsPage';
import { InvitationPage } from '@/modules/tenants/pages/InvitationPage';
import { TenantSelectionPage } from '@/modules/tenants/pages/TenantSelectionPage';

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/invitations', element: <InvitationPage /> },
    ],
  },
  {
    element: <AuthGuard />,
    children: [
      { path: '/tenants/select', element: <TenantSelectionPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <DashboardLayout />,
            children: [
              { path: '/', element: <DashboardPage /> },
              { path: '/bd/leads', element: <LeadListPage /> },
              { path: '/bd/leads/new', element: <LeadFormPage /> },
              { path: '/bd/leads/:leadId/edit', element: <LeadFormPage /> },
              { path: '/bd/leads/:leadId', element: <LeadDetailPage /> },
              { path: '/bd/follow-ups', element: <FollowUpsPage /> },
              { path: '/bd/opportunities', element: <OpportunityListPage /> },
              { path: '/bd/opportunities/:opportunityId', element: <OpportunityDetailPage /> },
              { path: '/bd/tenders', element: <TenderListPage /> },
              { path: '/bd/tenders/:tenderId', element: <TenderDetailPage /> },
              { path: '/projects', element: <ProjectListPage /> },
              { path: '/projects/:projectId', element: <ProjectDetailPage /> },
              { path: '/projects/:projectId/boq', element: <BoqPage /> },
              { path: '/indents', element: <IndentListPage /> },
              { path: '/indents/new', element: <IndentFormPage /> },
              { path: '/indents/:indentId', element: <IndentDetailPage /> },
              { path: '/indents/:indentId/edit', element: <IndentFormPage /> },
              { path: '/procurement', element: <ProcurementPage /> },
              { path: '/procurement/rfqs', element: <RfqListPage /> },
              { path: '/procurement/purchase-orders', element: <PoListPage /> },
              { path: '/procurement/purchase-orders/new', element: <PoCreatePage /> },
              { path: '/procurement/purchase-orders/:poId/print', element: <PoPrintPage /> },
              { path: '/procurement/tracker', element: <PoTrackerPage /> },
              { path: '/procurement/po-templates', element: <PoTemplatesPage /> },
              { path: '/procurement/rfqs/:rfqId', element: <RfqDetailPage /> },
              { path: '/procurement/purchase-orders/:poId', element: <PoDetailPage /> },
              { path: '/stores', element: <StoresPage /> },
              { path: '/stores/grns/new', element: <GrnFormPage /> },
              { path: '/stores/grns/:grnId', element: <GrnDetailPage /> },
              { path: '/stores/grns/:grnId/edit', element: <GrnFormPage /> },
              { path: '/accounts', element: <AccountsPage /> },
              { path: '/me', element: <MyWorkspacePage /> },
              { path: '/payroll', element: <PayrollPage /> },
              { path: '/payroll/runs/:runId', element: <PayrollRunPage /> },
              { path: '/payslips/:slipId', element: <PayslipPage /> },
              { path: '/hr', element: <HrPage /> },
              { path: '/hr/setup', element: <HrSetupPage /> },
              { path: '/hr/employees/new', element: <EmployeeFormPage /> },
              { path: '/hr/employees/:employeeId', element: <EmployeeDetailPage /> },
              { path: '/hr/employees/:employeeId/edit', element: <EmployeeFormPage /> },
              { path: '/accounts/invoices/new', element: <InvoiceFormPage /> },
              { path: '/accounts/invoices/:invoiceId', element: <InvoiceDetailPage /> },
              { path: '/accounts/invoices/:invoiceId/edit', element: <InvoiceFormPage /> },
              { path: '/reports', element: <ReportsPage /> },
              { path: '/reports/:reportKey', element: <ReportPage /> },
              { path: '/settings', element: <SettingsPage /> },
              { path: '/masters/materials', element: <MaterialListPage /> },
              { path: '/masters/vendors', element: <VendorListPage /> },
              { path: '/masters/vendors/:vendorId', element: <VendorDetailPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
