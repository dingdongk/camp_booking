do $seed$
declare
  pw   constant text := 'Camp@2026';
  t    constant date := vn_today();

  u_c1  constant uuid := '11111111-0000-0000-0000-000000000001';
  u_c2  constant uuid := '11111111-0000-0000-0000-000000000002';
  u_cs  constant uuid := '11111111-0000-0000-0000-000000000003';
  u_o1  constant uuid := '22222222-0000-0000-0000-000000000001';
  u_o2  constant uuid := '22222222-0000-0000-0000-000000000002';
  u_ad  constant uuid := '33333333-0000-0000-0000-000000000001';

  s1 constant uuid := 'c0000000-0000-0000-0000-000000000001';
  s2 constant uuid := 'c0000000-0000-0000-0000-000000000002';
  s3 constant uuid := 'c0000000-0000-0000-0000-000000000003';
  s4 constant uuid := 'c0000000-0000-0000-0000-000000000004';
  s5 constant uuid := 'c0000000-0000-0000-0000-000000000005';
  s6 constant uuid := 'c0000000-0000-0000-0000-000000000006';

  c1_name  constant text := 'Nguyễn Minh Anh';
  c1_phone constant text := '0901000001';
  c1_mail  constant text := 'camper1@vietcamp.test';
  c2_name  constant text := 'Trần Quốc Bảo';
  c2_phone constant text := '0901000002';
  c2_mail  constant text := 'camper2@vietcamp.test';

  opt1 uuid; opt2 uuid; opt5 uuid;
  vr uuid;
begin
  if exists (select 1 from auth.users where email = 'admin@vietcamp.test') then
    raise notice 'Seed already applied, skipping.';
    return;
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change,
                          email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  select '00000000-0000-0000-0000-000000000000', v.id, 'authenticated', 'authenticated', v.email,
         extensions.crypt(pw, extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb, v.meta, now(), now(),
         '', '', '', '', '', '', '', ''
    from (values
      (u_c1, 'camper1@vietcamp.test',          '{"full_name":"Nguyễn Minh Anh","phone":"0901000001"}'::jsonb),
      (u_c2, 'camper2@vietcamp.test',          '{"full_name":"Trần Quốc Bảo","phone":"0901000002"}'::jsonb),
      (u_cs, 'camper.suspended@vietcamp.test', '{"full_name":"Lê Văn Khoá","phone":"0901000003"}'::jsonb),
      (u_o1, 'owner1@vietcamp.test',           '{"full_name":"Phạm Thanh Hùng","phone":"0902000001","role":"owner","business_name":"Thông Xanh Camping"}'::jsonb),
      (u_o2, 'owner2@vietcamp.test',           '{"full_name":"Đỗ Thu Hà","phone":"0902000002","role":"owner","business_name":"Bắc Bộ Outdoor"}'::jsonb),
      (u_ad, 'admin@vietcamp.test',            '{"full_name":"Quản trị VietCamp","phone":"0903000001"}'::jsonb)
    ) as v(id, email, meta);

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
         'email', now(), now(), now()
    from auth.users u where u.email like '%@vietcamp.test';

  update profiles set role = 'admin' where id = u_ad;
  update profiles set status = 'suspended' where id = u_cs;
  update owner_profiles set business_address = 'Hồ Tuyền Lâm, Phường 3, Đà Lạt, Lâm Đồng', tax_code = '5801000001',
         about = 'Doanh nghiệp gia đình, vận hành 4 khu cắm trại ở Tây Nguyên và Nam Trung Bộ.' where user_id = u_o1;
  update owner_profiles set business_address = 'Phường Ninh Khánh, TP Ninh Bình', tax_code = '2701000002',
         about = 'Khu cắm trại ven sông và hồ ở miền Bắc.' where user_id = u_o2;

  insert into campsites (id, owner_id, name, province, district, address, latitude, longitude, category,
                         description, area_ha, base_price_vnd, max_capacity, services, listing_status, is_active)
  values
    (s1, u_o1, 'Rừng Thông Tuyền Lâm', 'Lâm Đồng (Đà Lạt)', 'Đà Lạt', 'Khu du lịch Hồ Tuyền Lâm, Phường 3', 11.8960, 108.4290,
     'forest_mountain', 'Bãi cắm trại giữa rừng thông, cạnh hồ Tuyền Lâm. Có khu nướng BBQ và nhà vệ sinh nước nóng.', 3.5, 350000, 20,
     '{"Giao củi tận nơi","Cho thuê bếp nướng"}', 'listed', true),
    (s2, u_o1, 'Hồ Tà Đùng', 'Đắk Nông', 'Đắk Glong', 'Xã Đắk Som, ven hồ Tà Đùng', 11.9010, 107.9720,
     'lakeside', 'Điểm cắm trại nhỏ trên đồi nhìn ra hồ Tà Đùng. Chỉ nhận 4 khách mỗi đêm.', 0.8, 500000, 4,
     '{"Thuê thuyền kayak"}', 'listed', true),
    (s3, u_o1, 'Mũi Né Glamping', 'Bình Thuận', 'Phan Thiết', 'Phường Mũi Né, gần đồi cát đỏ', 10.9330, 108.2870,
     'glamping', 'Lều glamping sát biển. Đang tạm ngừng nhận khách để sửa chữa.', 1.2, 900000, 10,
     '{}', 'listed', false),
    (s4, u_o1, 'Đồi Chè Mộc Châu', 'Sơn La', 'Mộc Châu', 'Tiểu khu Bó Bun, Thị trấn Nông trường', 20.8460, 104.6340,
     'family_friendly', 'Bản nháp, owner chưa hoàn thiện thông tin.', 2.0, 300000, 12,
     '{}', 'draft', true),
    (s5, u_o2, 'Thung Lũng Tràng An', 'Ninh Bình', 'Hoa Lư', 'Xã Trường Yên, gần bến thuyền Tràng An', 20.2560, 105.8950,
     'family_friendly', 'Bãi cỏ rộng giữa núi đá vôi, phù hợp gia đình có trẻ nhỏ.', 4.0, 400000, 15,
     '{"Hướng dẫn chèo thuyền"}', 'listed', true),
    (s6, u_o2, 'Hồ Núi Cốc', 'Thái Nguyên', 'Đại Từ', 'Xã Tân Thái, ven hồ Núi Cốc', 21.5870, 105.7550,
     'lakeside', 'Đã bị admin ẩn sau khi có báo cáo campsite không còn hoạt động.', 2.5, 250000, 8,
     '{}', 'hidden', true);

  insert into campsite_amenities (campsite_id, amenity_id)
  select x.cid, a.id from (values
      (s1, 'Hot showers'), (s1, 'Toilets'), (s1, 'BBQ area'), (s1, 'Tent rental'), (s1, 'Parking'), (s1, 'Campfire area'),
      (s1, 'Vehicle access to pitch'), (s1, 'Step-free washrooms'),
      (s2, 'Toilets'), (s2, 'Drinking water'), (s2, 'Campfire area'),
      (s3, 'Hot showers'), (s3, 'Electricity'), (s3, 'Wi-Fi'), (s3, 'Wheelchair accessible path'),
      (s4, 'Toilets'),
      (s5, 'Toilets'), (s5, 'Drinking water'), (s5, 'Parking'), (s5, 'On-site shop'), (s5, 'Family friendly'), (s5, 'Vehicle access to pitch'),
      (s6, 'Toilets'), (s6, 'Lifeguard on duty')
    ) as x(cid, name) join amenities a on a.name = x.name;

  insert into campsite_photos (campsite_id, storage_path, sort_order, is_cover)
  select c.id, c.owner_id || '/campsites/' || c.id || '/' || n || '.jpg', n, n = 1
    from campsites c cross join generate_series(1, 3) n;

  insert into stay_options (campsite_id, name, description, price_vnd, sort_order) values
    (s1, 'Tự mang lều', 'Một vị trí dựng lều tự mang, tối đa 4 người.', 200000, 1),
    (s1, 'Thuê lều 2 người', 'Lều, túi ngủ và đèn đã chuẩn bị sẵn.', 450000, 2),
    (s5, 'Lều gia đình', 'Lều 6 người, có tấm lót và đèn.', 600000, 1);
  select id into opt1 from stay_options where campsite_id = s1 and sort_order = 1;
  select id into opt2 from stay_options where campsite_id = s1 and sort_order = 2;
  select id into opt5 from stay_options where campsite_id = s5;

  insert into nearby_places (campsite_id, name, distance_label) values
    (s1, 'Thiền viện Trúc Lâm', '2,5 km'), (s1, 'Chợ Đà Lạt', '7 km'),
    (s2, 'Bến thuyền Tà Đùng', '1,2 km'),
    (s3, 'Đồi cát đỏ', '0,8 km'),
    (s5, 'Bến thuyền Tràng An', '1 km'), (s5, 'Cố đô Hoa Lư', '4 km'),
    (s6, 'Bãi tắm Núi Cốc', 'trong khu');

  insert into unregistered_spots (name, province, address, latitude, longitude, info) values
    ('Đồi Cỏ Hồng', 'Lâm Đồng (Đà Lạt)', 'Xã Trạm Hành', 11.8260, 108.5800, 'Điểm cắm trại tự do, không có dịch vụ.'),
    ('Bãi đá Hang Rái', 'Ninh Thuận', 'Vườn quốc gia Núi Chúa', 11.6830, 109.1740, 'Không có nước ngọt.'),
    ('Thác Pongour', 'Lâm Đồng', 'Huyện Đức Trọng', 11.6880, 108.2630, 'Chỉ cắm trại ban ngày.'),
    ('Đảo Bình Hưng', 'Khánh Hòa', 'Cam Ranh', 11.7270, 109.2060, 'Cần thuê thuyền ra đảo.');

  insert into bookings (campsite_id, camper_id, stay_option_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, arrival_window, gear, note)
  values
    (s1, u_c1, opt2, t + 10, t + 12, 4, 0, 'pending', c1_name, c1_phone, c1_mail, '14:00 - 17:00', 'Thuê lều', 'Đi cùng 2 trẻ nhỏ'),
    (s2, u_c2, null, t + 5,  t + 6,  3, 0, 'pending', c2_name, c2_phone, c2_mail, 'Trước 14:00', 'Tự mang lều', null),
    (s1, u_c1, opt1, t,      t + 1,  1, 0, 'pending', c1_name, c1_phone, c1_mail, null, 'Tự mang lều', null);

  insert into bookings (campsite_id, camper_id, stay_option_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at)
  values
    (s2, u_c1, null, t + 5, t + 7, 1, 0, 'confirmed', c1_name, c1_phone, c1_mail, now() - interval '1 day'),
    (s1, u_c1, opt1, t + 3, t + 5, 2, 0, 'confirmed', c1_name, c1_phone, c1_mail, now() - interval '2 days'),
    (s1, u_c2, null, t + 1, t + 3, 2, 0, 'confirmed', c2_name, c2_phone, c2_mail, now() - interval '2 days'),
    (s1, u_c2, null, t - 5, t - 3, 1, 0, 'confirmed', c2_name, c2_phone, c2_mail, now() - interval '7 days');

  insert into bookings (campsite_id, camper_id, stay_option_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at, arrived_at)
  values (s5, u_c1, opt5, t, t + 2, 3, 0, 'arrived', c1_name, c1_phone, c1_mail, now() - interval '3 days', now());

  insert into bookings (campsite_id, camper_id, stay_option_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at, checked_in_at)
  values
    (s1, u_c2, null, t,     t + 2, 2, 0, 'checked_in', c2_name, c2_phone, c2_mail, now() - interval '3 days', now()),
    (s2, u_c1, null, t - 4, t - 2, 2, 0, 'checked_in', c1_name, c1_phone, c1_mail, now() - interval '6 days', now() - interval '4 days');

  insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at, rejection_reason)
  values (s5, u_c2, t + 8, t + 9, 2, 0, 'rejected', c2_name, c2_phone, c2_mail, now() - interval '1 day',
          'Khu cắm trại đã nhận đoàn lớn ngày này.');

  insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at, cancelled_by, cancel_reason, cancelled_at)
  values
    (s5, u_c1, t + 14, t + 16, 2, 0, 'cancelled', c1_name, c1_phone, c1_mail, null, u_c1, 'Đổi kế hoạch đi chơi.', now() - interval '1 day'),
    (s1, u_c2, t + 20, t + 21, 2, 0, 'cancelled', c2_name, c2_phone, c2_mail, now() - interval '4 days', u_o1, 'Bảo trì khu cắm trại.', now() - interval '2 days');

  insert into bookings (campsite_id, camper_id, stay_option_id, check_in, check_out, guests, total_price_vnd, status,
                        contact_name, contact_phone, contact_email, decided_at, checked_in_at, checked_out_at)
  values
    (s1, u_c1, opt1, t - 20, t - 18, 2, 0, 'completed', c1_name, c1_phone, c1_mail, now() - interval '25 days', now() - interval '20 days', now() - interval '18 days'),
    (s1, u_c2, null, t - 15, t - 13, 3, 0, 'completed', c2_name, c2_phone, c2_mail, now() - interval '18 days', now() - interval '15 days', now() - interval '13 days'),
    (s5, u_c1, null, t - 30, t - 28, 2, 0, 'completed', c1_name, c1_phone, c1_mail, now() - interval '35 days', now() - interval '30 days', now() - interval '28 days'),
    (s5, u_c2, opt5, t - 10, t - 8,  4, 0, 'completed', c2_name, c2_phone, c2_mail, now() - interval '12 days', now() - interval '10 days', now() - interval '8 days');

  update bookings b
     set total_price_vnd = coalesce((select so.price_vnd from stay_options so where so.id = b.stay_option_id),
                                    (select c.base_price_vnd from campsites c where c.id = b.campsite_id))
                           * (b.check_out - b.check_in);

  insert into campsite_day_inventory (campsite_id, day, capacity, booked)
  select b.campsite_id, d::date, c.max_capacity, sum(b.guests)
    from bookings b
    join campsites c on c.id = b.campsite_id
   cross join generate_series(b.check_in, b.check_out - 1, interval '1 day') d
   where b.status in ('pending', 'confirmed', 'arrived', 'checked_in')
   group by b.campsite_id, d::date, c.max_capacity;

  insert into campsite_day_inventory (campsite_id, day, capacity, is_closed)
  select s1, t + 25, max_capacity, true from campsites where id = s1;
  insert into campsite_day_inventory (campsite_id, day, capacity, is_override)
  values (s1, t + 12, 10, true)
  on conflict (campsite_id, day) do update set capacity = 10, is_override = true;

  insert into reviews (booking_id, campsite_id, author_id, rating, cleanliness, infrastructure, body)
  select id, s1, u_c1, 5, 5, 4, 'Rừng thông rất đẹp, nhà vệ sinh sạch, có nước nóng. Sẽ quay lại!'
    from bookings where campsite_id = s1 and camper_id = u_c1 and check_in = t - 20;
  insert into reviews (booking_id, campsite_id, author_id, rating, cleanliness, infrastructure, body, is_flagged, flag_reason)
  select id, s1, u_c2, 2, 2, 3, 'Cuối tuần rất đông, ồn ào tới khuya. Chủ khu không nhắc nhở.',
         true, 'Khách không ở khu vực có tiếng ồn, nội dung không đúng.'
    from bookings where campsite_id = s1 and camper_id = u_c2 and check_in = t - 15;
  insert into reviews (booking_id, campsite_id, author_id, rating, cleanliness, infrastructure, body, status, moderated_by, moderation_note)
  select id, s5, u_c1, 1, 1, 1, 'Nội dung quảng cáo cho một khu cắm trại khác, kèm số điện thoại.',
         'hidden', u_ad, 'Quảng cáo, vi phạm quy định.'
    from bookings where campsite_id = s5 and camper_id = u_c1 and check_in = t - 30;

  insert into favorites (user_id, campsite_id) values (u_c1, s1), (u_c1, s5), (u_c2, s2);

  insert into reports (campsite_id, reporter_id, category, body) values
    (s2, u_c1, 'overcrowding', 'Ngày lễ khu cắm trại nhận quá nhiều khách, không còn chỗ dựng lều.');
  insert into reports (campsite_id, reporter_id, category, body, status, admin_reply, handled_by) values
    (s5, u_c2, 'inaccurate_info', 'Ảnh trên trang khác hoàn toàn so với thực tế.', 'info_requested',
     'Bạn có thể gửi thêm ảnh chụp thực tế không?', u_ad),
    (s6, u_c1, 'inactive', 'Đến nơi thì khu cắm trại đã đóng cửa, không có ai.', 'resolved',
     'Đã xác minh và ẩn campsite khỏi tìm kiếm.', u_ad),
    (s1, u_c2, 'other', 'Giá cao hơn khu bên cạnh.', 'rejected',
     'Giá do chủ khu quyết định, không vi phạm quy định.', u_ad);

  insert into verification_requests (campsite_id, submitted_by, status, reviewed_by, reviewed_at)
  values (s1, u_o1, 'approved', u_ad, now()) returning id into vr;
  insert into verification_documents (request_id, doc_type, reference_no, file_name, storage_path, mime_type, size_bytes, status) values
    (vr, 'Giấy chứng nhận đăng ký kinh doanh', '5801000001', 'dang-ky-kinh-doanh.pdf', u_o1 || '/verification/s1-dkkd.pdf', 'application/pdf', 245000, 'approved'),
    (vr, 'Giấy chứng nhận PCCC', 'PC-2026-118', 'pccc.pdf', u_o1 || '/verification/s1-pccc.pdf', 'application/pdf', 180000, 'approved');

  insert into verification_requests (campsite_id, submitted_by) values (s2, u_o1) returning id into vr;
  insert into verification_documents (request_id, doc_type, file_name, storage_path, mime_type, size_bytes) values
    (vr, 'Giấy chứng nhận đăng ký kinh doanh', 'dkkd-ta-dung.pdf', u_o1 || '/verification/s2-dkkd.pdf', 'application/pdf', 210000);

  insert into verification_requests (campsite_id, submitted_by, status, reviewed_by, reviewed_at, rejection_reason)
  values (s3, u_o1, 'rejected', u_ad, now(), 'Ảnh giấy tờ bị mờ, không đọc được số hiệu.') returning id into vr;
  insert into verification_documents (request_id, doc_type, file_name, storage_path, mime_type, size_bytes, status) values
    (vr, 'Giấy tờ đất', 'giay-to-dat.jpg', u_o1 || '/verification/s3-dat.jpg', 'image/jpeg', 820000, 'rejected');

  insert into verification_requests (campsite_id, submitted_by, status, reviewed_by, reviewed_at, created_at)
  values (s5, u_o2, 'approved', u_ad, now() - interval '5 months', now() - interval '5 months') returning id into vr;
  insert into verification_documents (request_id, doc_type, file_name, storage_path, mime_type, size_bytes, status) values
    (vr, 'Giấy chứng nhận đăng ký kinh doanh', 'dkkd-trang-an.pdf', u_o2 || '/verification/s5-dkkd.pdf', 'application/pdf', 230000, 'approved');

  insert into verification_requests (campsite_id, submitted_by, status, reviewed_by, reviewed_at)
  values (s6, u_o2, 'approved', u_ad, now() - interval '1 month');

  update campsites set active_confirmed_at = now() where id = s1;
  update campsites set active_confirmed_at = now() - interval '1 month' where id = s6;
  update campsites set active_confirmed_at = now() - interval '4 months' where id = s5;

  insert into announcements (title, body, audience, status, author_id, published_at) values
    ('Bảo trì hệ thống 01/12', 'VietCamp sẽ bảo trì từ 0h đến 2h sáng ngày 01/12.', 'all', 'published', u_ad, now() - interval '2 days'),
    ('Mẹo cắm trại mùa mưa', 'Mang theo tấm bạt và kiểm tra dự báo thời tiết trước khi đi.', 'campers', 'published', u_ad, now() - interval '5 days'),
    ('Nhắc xác nhận hoạt động', 'Chủ khu nhớ xác nhận campsite còn hoạt động mỗi 3 tháng để giữ huy hiệu xác minh.', 'owners', 'published', u_ad, now() - interval '1 day'),
    ('Chương trình Tết 2027', 'Đang soạn.', 'all', 'draft', u_ad, null);

  raise notice 'Seed applied for %', t;
end
$seed$;
