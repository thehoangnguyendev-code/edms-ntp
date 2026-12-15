-- SOP.0003 5.3.2: the annual periodic training requirement also covers the trends in errors (audits, complaints, OOS investigations, CAPA, observations in the manufacturing area).
-- It is a reminder like the other three contents; the keyword is looked for in the title of a line and can be changed in Required Contents.
INSERT INTO training_annual_mandatory_topics (name, name_vi, keyword) VALUES
 ('Error trends', 'Xu hướng lỗi', 'trend')
ON CONFLICT (name) DO NOTHING;
