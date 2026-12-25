import React from 'react';
import { BrowserRouter, Routes, Route, useSearchParams } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-next';
import NewLandingPage from './NewLandingPage';
import VendorEmailSender from './VendorEmailSender';
import AdminPanel from './AdminPanel';
import './App.css';
import './index.css';
import DemoPanel from './DemoPanel';
import WhatsappBroadcast from './WhatsappBroadcast';
import EmailDispatchHistory from './EmailDispatchHistory';
import EnquiryMapper from './EnquiryMapper';
import AdminAuthGuard from './AdminAuthGuard';
import AdminAddProduct from './AdminAddProduct';
import ProductsOpenForEnquiries from './ProductsOpenForEnquiries';
import OpportunityView from './OpportunityView';
import SendEnquiryToVendors from './SendEnquiryToVendors';
import VendorSupplyOfferForm from './VendorSupplyOfferForm';
import SupplyOffersHub from './SupplyOffersHub';
import SupplyOfferViewPage from './SupplyOfferViewPage';
// eslint-disable-next-line no-unused-vars
import BuyerOfferViewPage from './BuyerOfferViewPage';
import GlobalTradeHub from './GlobalTradeHub';
import GlobalTradeSendProductPage from './GlobalTradeSendProductPage';
import GlobalTradeFtaTariffsPage from './GlobalTradeFtaTariffsPage';
import { DpdpStandalonePage } from './components/DpdpCompliance';
import NotFound404Page from './components/NotFound404Page';

// Dispatches /supply-offer route strictly for signed vendor quotation submission or document viewing.
// Direct /supply-offer access without valid vendor parameters never exposes the Admin Hub.
function SupplyOfferRouteDispatcher() {
  const [searchParams] = useSearchParams();

  // 1. Explicit view parameter -> Document PDF View (guarded by sig / Admin JWT inside component)
  if (searchParams.get('view') === 'true' || searchParams.get('view') === '1') {
    return <SupplyOfferViewPage />;
  }

  // 2. Vendor RFQ offer submission or price revision -> VendorSupplyOfferForm (guarded by sig / Admin JWT)
  if (
    searchParams.has('rfq') ||
    searchParams.get('mode') === 'revise'
  ) {
    return <VendorSupplyOfferForm />;
  }

  // 3. Isolated offerRef -> Document PDF View (guarded by sig / Admin JWT)
  if (searchParams.has('offerRef')) {
    return <SupplyOfferViewPage />;
  }

  // 4. Direct /supply-offer with missing parameters -> Attractive 404 "Nothing to Show"
  return (
    <NotFound404Page
      badgeText="404 • Nothing to Show"
      title="We Have Nothing to Show Here"
      description="This quotation link is incomplete or restricted. Please open the exact link provided in your official Synergy5M email."
    />
  );
}

function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <div className="App">
          <Routes>
            <Route path="/" element={<NewLandingPage />} />
            <Route path="/admin" element={<AdminPanel />} />
            <Route
              path="/vendor-emails"
              element={
                <AdminAuthGuard>
                  <VendorEmailSender />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/demo-req"
              element={
                <AdminAuthGuard>
                  <DemoPanel />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/whatsapp"
              element={
                <AdminAuthGuard>
                  <WhatsappBroadcast />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/email-history"
              element={
                <AdminAuthGuard>
                  <EmailDispatchHistory />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/enquiryMapper"
              element={
                <AdminAuthGuard>
                  <EnquiryMapper />
                </AdminAuthGuard>
              }
            />
            <Route path="/admin/dashboard" element={<AdminAuthGuard><AdminAddProduct initialTab="dashboard" /></AdminAuthGuard>} />
            <Route path="/admin/products/add" element={<AdminAuthGuard><AdminAddProduct initialTab="form" /></AdminAuthGuard>} />
            <Route path="/admin/add-product" element={<AdminAuthGuard><AdminAddProduct initialTab="form" /></AdminAuthGuard>} />
            <Route path="/admin/collective-enquiries" element={<AdminAuthGuard><AdminAddProduct initialTab="enquiries" /></AdminAuthGuard>} />
            <Route path="/admin/enquiries" element={<AdminAuthGuard><AdminAddProduct initialTab="enquiries" /></AdminAuthGuard>} />
            <Route path="/admin/products" element={<AdminAuthGuard><AdminAddProduct initialTab="table" /></AdminAuthGuard>} />
            <Route path="/admin/opportunity-view" element={<AdminAuthGuard><OpportunityView /></AdminAuthGuard>} />
            <Route path="/admin/opportunity/:id" element={<AdminAuthGuard><OpportunityView /></AdminAuthGuard>} />
            <Route
              path="/admin/opportunity/:id/send-to-vendors"
              element={
                <AdminAuthGuard>
                  <SendEnquiryToVendors />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/opportunity-send-to-vendors"
              element={
                <AdminAuthGuard>
                  <SendEnquiryToVendors />
                </AdminAuthGuard>
              }
            />
            <Route path="/admin/opportunities" element={<AdminAuthGuard><OpportunityView /></AdminAuthGuard>} />
            <Route path="/products-open-for-enquiries" element={<ProductsOpenForEnquiries embedded={false} />} />
            <Route path="/collective-buying-opportunities" element={<ProductsOpenForEnquiries embedded={false} />} />
            <Route path="/collective-buy" element={<ProductsOpenForEnquiries embedded={false} />} />

            {/* Protected Admin Supply Offers & Evaluation Routes */}
            <Route path="/supply-offers" element={<AdminAuthGuard><SupplyOffersHub defaultTab="sent" /></AdminAuthGuard>} />
            <Route path="/supply-offer" element={<SupplyOfferRouteDispatcher />} />
            <Route path="/supply-offer/view" element={<SupplyOfferViewPage />} />
            <Route path="/offer-view/:offerRef" element={<SupplyOfferViewPage />} />
            <Route path="/submittedoffer" element={<AdminAuthGuard><SupplyOffersHub defaultTab="submitted" /></AdminAuthGuard>} />
            <Route path="/submitted-offers" element={<AdminAuthGuard><SupplyOffersHub defaultTab="submitted" /></AdminAuthGuard>} />
            <Route path="/submitted-offer" element={<AdminAuthGuard><SupplyOffersHub defaultTab="submitted" /></AdminAuthGuard>} />
            <Route path="/commercial-evaluation" element={<AdminAuthGuard><SupplyOffersHub defaultTab="evaluation" /></AdminAuthGuard>} />
            <Route path="/admin/commercial-evaluation" element={<AdminAuthGuard><SupplyOffersHub defaultTab="evaluation" /></AdminAuthGuard>} />
            <Route path="/quote-evaluation" element={<AdminAuthGuard><SupplyOffersHub defaultTab="evaluation" /></AdminAuthGuard>} />
            <Route path="/vendor/supply-offer" element={<VendorSupplyOfferForm />} />

            {/* Stage 7: Buyer-Specific Allocation & Offer View Routes */}
            <Route path="/buyer/offer/:allocationId" element={<BuyerOfferViewPage />} />
            <Route path="/buyer-offer/:allocationId" element={<BuyerOfferViewPage />} />
            <Route path="/buyer/offer" element={<BuyerOfferViewPage />} />

            {/* Protected Admin Global Trade Connect Routes (dedicated sidebar workspace) */}
            <Route
              path="/admin/global-trade-connect"
              element={
                <AdminAuthGuard>
                  <GlobalTradeHub />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/global-trade-connect/vendors"
              element={
                <AdminAuthGuard>
                  <GlobalTradeHub />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/global-trade-connect/send-enquiry"
              element={
                <AdminAuthGuard>
                  <GlobalTradeSendProductPage />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/global-trade-connect/:id/send-product-details"
              element={
                <AdminAuthGuard>
                  <GlobalTradeSendProductPage />
                </AdminAuthGuard>
              }
            />
            <Route
              path="/admin/global-trade-connect/fta-tariffs"
              element={
                <AdminAuthGuard>
                  <GlobalTradeFtaTariffsPage />
                </AdminAuthGuard>
              }
            />

            {/* DPDP Act 2023 Legal & Data Principal Rights Routes */}
            <Route path="/privacy-policy" element={<DpdpStandalonePage initialTab="privacy" />} />
            <Route path="/terms-of-use" element={<DpdpStandalonePage initialTab="terms" />} />
            <Route path="/dpdp-rights" element={<DpdpStandalonePage initialTab="rights" />} />

            <Route path="*" element={<NotFound404Page />} />
          </Routes>
        </div>
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
